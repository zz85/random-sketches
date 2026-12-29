"""Reads GrappleMap.txt (https://github.com/Eelis/GrappleMap, public domain): positions and transitions
of two players, 23 joints each. A sequence with one pose is a position, with more it is a transition.
`graph` says which position each transition starts from and ends in, whatever its place, heading or mirroring."""
import re,numpy as np
J="LeftToe RightToe LeftHeel RightHeel LeftAnkle RightAnkle LeftKnee RightKnee LeftHip RightHip LeftShoulder RightShoulder LeftElbow RightElbow LeftWrist RightWrist LeftHand RightHand LeftFingers RightFingers Core Neck Head".split()
D={c:i for i,c in enumerate("abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789")}
def dec(s):
    v=np.array([D[c] for c in s]);v=(v[::2]*62+v[1::2])/1000.;p=v.reshape(2,23,3);p=p-np.array([2,0,2]);return p
def load(f):
    seqs=[];desc=[];buf='';pos=None
    for n,l in enumerate(open(f),1):
        l=l.rstrip('\n')
        if l.startswith(' '):
            if pos is None: pos=[];seqs.append(dict(desc=desc,line=n-len(desc),pos=pos));desc=[]
            buf+=l.strip()
            if len(buf)==276: pos.append(dec(buf));buf=''
        else: pos=None;desc.append(l)
    for s in seqs:s['pos']=np.array(s['pos'])
    return seqs
MIR=[1,0,3,2,5,4,7,6,9,8,11,10,13,12,15,14,17,16,19,18,20,21,22]
def fit(a,b):
    """yaw+shift taking a to b; returns (err,R,t)"""
    A=a.reshape(-1,3);B=b.reshape(-1,3);ca=A.mean(0);cb=B.mean(0);a0=A-ca;b0=B-cb
    # rotation about y: x' = c x + s z ; z' = -s x + c z
    s=(b0[:,0]*a0[:,2]-b0[:,2]*a0[:,0]).sum();c=(b0[:,0]*a0[:,0]+b0[:,2]*a0[:,2]).sum();h=np.hypot(s,c);s/=h;c/=h
    R=np.array([[c,0,s],[0,1,0],[-s,0,c]]);t=cb-R@ca;t[1]=0
    return np.abs(A@R.T+t-B).max(),R,t
def variants(p):
    m=p[:,MIR]*np.array([-1,1,1])
    return {(0,0):p,(1,0):p[::-1],(0,1):m,(1,1):m[::-1]}
def graph(seqs):
    nodes=[s for s in seqs if len(s['pos'])==1];edges=[s for s in seqs if len(s['pos'])>1]
    def sig(p):
        # invariant under yaw/shift/mirror: sorted distances + heights
        q=np.sort(np.concatenate([p[0,:,1],p[1,:,1]]));return q
    S=np.array([sig(n['pos'][0]) for n in nodes])
    def find(p):
        d=np.abs(S-sig(p)).max(1)
        for i in np.where(d<.02)[0]:
            for k,v in variants(nodes[i]['pos'][0]).items():
                e,R,t=fit(v,p)
                if e<.03:return i,k,R,t
        return None
    for e in edges:e['from']=find(e['pos'][0]);e['to']=find(e['pos'][-1])
    return nodes,edges
