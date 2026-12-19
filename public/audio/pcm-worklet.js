// AudioWorklet uses a box-integrating resampler, which averages source
// samples before decimation. No media data goes to the speaker output.
class RoundsPCM extends AudioWorkletProcessor {
  constructor(){
    super();this.active=false;this.frame=[];this.seq=0;this.offset=0;this.phase=0;this.sum=0;this.weight=0;this.meter=0
    this.port.onmessage=e=>{
      if(e.data==='start')this.active=true
      if(e.data==='pause')this.active=false
      if(e.data==='stop'){this.active=false;this.flush();this.port.postMessage({type:'stop',sequence:this.seq-1,samples:this.offset})}
    }
  }
  flush(){
    if(!this.frame.length)return
    const b=new ArrayBuffer(8+this.frame.length*2),v=new DataView(b)
    v.setUint32(0,this.seq++,true);v.setUint32(4,this.offset,true)
    for(let i=0;i<this.frame.length;i++)v.setInt16(8+i*2,Math.round(Math.max(-1,Math.min(1,this.frame[i]))*32767),true)
    this.offset+=this.frame.length;this.frame=[];this.port.postMessage({type:'frame',buffer:b},[b])
  }
  process(inputs,outputs){
    const a=inputs[0]??[],b=inputs[1]??[],n=outputs[0]?.[0]?.length??128
    let ma=0,mb=0
    for(let i=0;i<n;i++){
      const x=a.reduce((n,c)=>n+(c[i]??0),0)/Math.max(1,a.length),y=b.reduce((n,c)=>n+(c[i]??0),0)/Math.max(1,b.length)
      ma+=x*x;mb+=y*y
      if(!this.active)continue
      let remain=16000/sampleRate
      while(remain>0){
        const take=Math.min(remain,1-this.phase);this.sum+=(x+y)*.5*take;this.weight+=take;this.phase+=take;remain-=take
        if(this.phase>=1-1e-9){
          this.frame.push(this.sum/this.weight);this.phase=0;this.weight=0;this.sum=0
          if(this.frame.length===1600)this.flush()
        }
      }
    }
    if(++this.meter%Math.max(1,Math.round(sampleRate/n/15))===0)this.port.postMessage({type:'meter',mic:Math.sqrt(ma/n),call:Math.sqrt(mb/n)})
    return true
  }
}
registerProcessor('rounds-pcm',RoundsPCM)
