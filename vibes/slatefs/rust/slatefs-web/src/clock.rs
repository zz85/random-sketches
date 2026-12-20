//! The browser's clock for SlateDB: wall time from `Date`, sleeps on one JS timer.
//!
//! tokio's timer needs `std::time::Instant`, which wasm32-unknown-unknown lacks.
//! All pending sleeps live in one ordered map and a single `setTimeout` is armed
//! for the earliest, so the many timeouts SlateDB creates cost no JS calls unless
//! they become the next deadline.

use crate::{glue, rt};
use chrono::{DateTime, TimeZone, Utc};
use slatedb_common::clock::{SystemClock, SystemClockTicker};
use std::collections::BTreeMap;
use std::future::Future;
use std::pin::Pin;
use std::sync::Mutex;
use std::task::{Context, Poll, Waker};
use std::time::Duration;

const MAX_TIMEOUT_MS: f64 = 2_000_000_000.0; // setTimeout overflows past 2^31 ms

struct Timers {
    next_id: u64,
    /// (deadline in microseconds of `performance.now()`, id) -> waker
    pending: BTreeMap<(u64, u64), Waker>,
    /// deadline the JS timer is armed for
    armed: Option<u64>,
}

static TIMERS: Mutex<Timers> = Mutex::new(Timers {
    next_id: 1,
    pending: BTreeMap::new(),
    armed: None,
});

fn now_us() -> u64 {
    (glue::rt_now() * 1000.0) as u64
}

fn arm(timers: &mut Timers) {
    match timers.pending.keys().next() {
        Some(&(deadline, _)) => {
            if timers.armed != Some(deadline) {
                timers.armed = Some(deadline);
                let ms = deadline.saturating_sub(now_us()) as f64 / 1000.0;
                glue::rt_arm_timer(ms.min(MAX_TIMEOUT_MS));
            }
        }
        None => {
            if timers.armed.take().is_some() {
                glue::rt_disarm_timer();
            }
        }
    }
}

/// Called from JS when the timer fires.
pub fn on_timer() {
    let due: Vec<Waker> = {
        let mut timers = TIMERS.lock().unwrap();
        timers.armed = None;
        let now = now_us();
        let later = timers.pending.split_off(&(now + 1, 0));
        let due = std::mem::replace(&mut timers.pending, later);
        arm(&mut timers);
        due.into_values().collect()
    };
    for waker in due {
        waker.wake();
    }
    rt::drive();
}

pub struct Sleep {
    deadline: u64,
    id: u64,
}

impl Sleep {
    pub fn new(duration: Duration) -> Self {
        let us = u64::try_from(duration.as_micros()).unwrap_or(u64::MAX);
        Sleep {
            deadline: now_us().saturating_add(us),
            id: 0,
        }
    }
}

impl Future for Sleep {
    type Output = ();
    fn poll(mut self: Pin<&mut Self>, cx: &mut Context<'_>) -> Poll<()> {
        let mut timers = TIMERS.lock().unwrap();
        if now_us() >= self.deadline {
            if self.id != 0 {
                timers.pending.remove(&(self.deadline, self.id));
                self.id = 0;
                arm(&mut timers);
            }
            return Poll::Ready(());
        }
        if self.id == 0 {
            self.id = timers.next_id;
            timers.next_id += 1;
        }
        timers
            .pending
            .insert((self.deadline, self.id), cx.waker().clone());
        arm(&mut timers);
        Poll::Pending
    }
}

impl Drop for Sleep {
    fn drop(&mut self) {
        if self.id != 0 {
            let mut timers = TIMERS.lock().unwrap();
            timers.pending.remove(&(self.deadline, self.id));
            arm(&mut timers);
        }
    }
}

pub fn sleep(duration: Duration) -> Pin<Box<dyn Future<Output = ()> + Send + 'static>> {
    Box::pin(Sleep::new(duration))
}

#[derive(Debug, Default)]
pub struct WebClock;

impl SystemClock for WebClock {
    fn now(&self) -> DateTime<Utc> {
        Utc.timestamp_millis_opt(js_sys::Date::now() as i64)
            .single()
            .expect("Date.now() is a valid timestamp")
    }

    fn sleep<'a>(&'a self, duration: Duration) -> Pin<Box<dyn Future<Output = ()> + Send + 'a>> {
        Box::pin(Sleep::new(duration))
    }

    fn ticker<'a>(&'a self, duration: Duration) -> SystemClockTicker<'a> {
        SystemClockTicker::new(self, duration)
    }
}
