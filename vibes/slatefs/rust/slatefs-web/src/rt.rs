//! Drives a tokio current-thread runtime from the browser's event loop.
//!
//! SlateDB is written against tokio: it spawns background tasks on a runtime
//! `Handle` and waits on them. A browser thread cannot block, so the runtime is
//! never parked. Instead [`drive`] runs it until it has nothing left to do (or a
//! time slice is used up) and returns to JS. Everything that can make a task
//! runnable again comes from JS and calls [`drive`] afterwards: an exported call,
//! the timer, or a promise that settled.
//!
//! "Nothing left to do" is tokio's own signal: the `on_thread_park` hook runs when
//! the scheduler would otherwise block, and it wakes the `block_on` future, which
//! then returns (tokio polls instead of blocking when the hook made work).

use crate::glue;
use js_sys::Promise;
use send_wrapper::SendWrapper;
use std::future::Future;
use std::pin::Pin;
use std::sync::atomic::{AtomicBool, AtomicU32, AtomicU64, Ordering};
use std::sync::{Mutex, OnceLock};
use std::task::{Context, Poll, Waker};
use tokio::runtime::{Builder, Runtime};
use tokio::sync::oneshot;
use wasm_bindgen::prelude::*;

/// Longest uninterrupted run of the runtime before queued JS events get a turn.
const SLICE_MS: f64 = 12.0;

static RUNTIME: OnceLock<Runtime> = OnceLock::new();
static IDLE: AtomicBool = AtomicBool::new(false);
static SLICE_OVER: AtomicBool = AtomicBool::new(false);
static DRIVING: AtomicBool = AtomicBool::new(false);
static YIELD_PENDING: AtomicBool = AtomicBool::new(false);
static POLLS: AtomicU32 = AtomicU32::new(0);
/// End of the current slice: `performance.now()` milliseconds, as f64 bits.
static DEADLINE: AtomicU64 = AtomicU64::new(0);
static DRIVE_WAKER: Mutex<Option<Waker>> = Mutex::new(None);

fn wake_driver() {
    if let Some(waker) = DRIVE_WAKER.lock().unwrap().as_ref() {
        waker.wake_by_ref();
    }
}

pub fn runtime() -> &'static Runtime {
    RUNTIME.get_or_init(|| {
        Builder::new_current_thread()
            // The scheduler has run out of runnable tasks: end the drive.
            .on_thread_park(|| {
                IDLE.store(true, Ordering::Relaxed);
                wake_driver();
            })
            // Still busy: end the drive when the slice is used up.
            .on_after_task_poll(|_| {
                if POLLS.fetch_add(1, Ordering::Relaxed) & 7 == 7
                    && glue::rt_now() >= f64::from_bits(DEADLINE.load(Ordering::Relaxed))
                {
                    SLICE_OVER.store(true, Ordering::Relaxed);
                    wake_driver();
                }
            })
            .build()
            .expect("tokio current-thread runtime")
    })
}

/// Completes with `true` once the runtime is idle, or `false` when the slice ends.
struct RunUntilIdle;

impl Future for RunUntilIdle {
    type Output = bool;

    fn poll(self: Pin<&mut Self>, cx: &mut Context<'_>) -> Poll<bool> {
        if IDLE.swap(false, Ordering::Relaxed) {
            return Poll::Ready(true);
        }
        if SLICE_OVER.swap(false, Ordering::Relaxed) {
            return Poll::Ready(false);
        }
        // Not woken here: tokio blocks (and so calls the park hook) only when
        // neither a task nor this future is runnable.
        *DRIVE_WAKER.lock().unwrap() = Some(cx.waker().clone());
        Poll::Pending
    }
}

/// Runs spawned tasks until none is runnable. Safe to call at any time from JS
/// callbacks; a call made while the runtime is already running does nothing.
pub fn drive() {
    if DRIVING.swap(true, Ordering::Relaxed) {
        return;
    }
    IDLE.store(false, Ordering::Relaxed);
    SLICE_OVER.store(false, Ordering::Relaxed);
    DEADLINE.store((glue::rt_now() + SLICE_MS).to_bits(), Ordering::Relaxed);
    let idle = runtime().block_on(RunUntilIdle);
    DRIVING.store(false, Ordering::Relaxed);
    if !idle && !YIELD_PENDING.swap(true, Ordering::Relaxed) {
        glue::rt_yield();
    }
}

/// Called from JS after a macrotask yield.
pub fn on_yield() {
    YIELD_PENDING.store(false, Ordering::Relaxed);
    drive();
}

/// A future that is only ever polled on the one thread wasm has.
struct Local<F>(SendWrapper<F>);

impl<F: Future> Future for Local<F> {
    type Output = F::Output;
    fn poll(self: Pin<&mut Self>, cx: &mut Context<'_>) -> Poll<F::Output> {
        // SAFETY: structural pinning of the only field.
        let inner = unsafe { self.map_unchecked_mut(|s| &mut *s.0) };
        inner.poll(cx)
    }
}

/// Spawns a task that may hold JS values. Does not run it; see [`drive`].
pub fn spawn_local<F>(fut: F)
where
    F: Future<Output = ()> + 'static,
{
    runtime().spawn(Local(SendWrapper::new(fut)));
}

/// Runs `fut` on the runtime and returns a JS promise for its result.
pub fn promise<F>(fut: F) -> Promise
where
    F: Future<Output = Result<JsValue, JsValue>> + 'static,
{
    let mut fut = Some(fut);
    let promise = Promise::new(&mut |resolve, reject| {
        let fut = fut.take().expect("promise executor runs once");
        spawn_local(async move {
            match fut.await {
                Ok(value) => {
                    let _ = resolve.call1(&JsValue::UNDEFINED, &value);
                }
                Err(error) => {
                    let _ = reject.call1(&JsValue::UNDEFINED, &error);
                }
            }
        });
    });
    drive();
    promise
}

#[wasm_bindgen(
    inline_js = "export function settle(p, cb) { p.then((v) => cb(true, v), (e) => cb(false, e)); }"
)]
extern "C" {
    fn settle(promise: &Promise, cb: JsValue);
}

/// The settled value of a JS promise, awaited from a tokio task. `Send`, so it can
/// be awaited inside the `Send` futures SlateDB and object_store require.
pub struct JsWait(oneshot::Receiver<SendWrapper<Result<JsValue, JsValue>>>);

impl Future for JsWait {
    type Output = Result<JsValue, JsValue>;
    fn poll(mut self: Pin<&mut Self>, cx: &mut Context<'_>) -> Poll<Self::Output> {
        match Pin::new(&mut self.0).poll(cx) {
            Poll::Ready(Ok(result)) => Poll::Ready(result.take()),
            Poll::Ready(Err(_)) => Poll::Ready(Err(JsValue::from_str("promise callback dropped"))),
            Poll::Pending => Poll::Pending,
        }
    }
}

pub fn js_await(promise: Promise) -> JsWait {
    let (tx, rx) = oneshot::channel();
    let cb = Closure::once_into_js(move |ok: bool, value: JsValue| {
        let _ = tx.send(SendWrapper::new(if ok { Ok(value) } else { Err(value) }));
        drive();
    });
    settle(&promise, cb);
    JsWait(rx)
}
