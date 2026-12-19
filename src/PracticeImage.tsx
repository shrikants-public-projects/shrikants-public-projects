import { useState,useRef } from 'react'
import { ImagePlus, Trash2 } from 'lucide-react'
import { initials } from './format'
import type { Practice } from './types'

// Only raster files are decoded locally, then re-encoded without metadata.
async function encodePhoto(file:File) {
  if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>20*1024*1024)throw Error('Choose a JPEG, PNG or WebP up to 20 MB.')
  const bitmap=await createImageBitmap(file)
  try {
    const scale=Math.min(1,640/Math.max(bitmap.width,bitmap.height))
    const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale))
    const context=canvas.getContext('2d',{alpha:false});if(!context)throw Error('Image processing is unavailable.')
    context.fillStyle='#ffffff';context.fillRect(0,0,canvas.width,canvas.height);context.drawImage(bitmap,0,0,canvas.width,canvas.height)
    for(const quality of [.88,.72,.55]){
      const url=canvas.toDataURL('image/webp',quality)
      if(url.startsWith('data:image/webp;base64,')&&url.length<430000)return url.split(',')[1]
    }
    throw Error('Could not compress this image. Choose a smaller photo.')
  } finally {bitmap.close()}
}

export function PracticeAvatar({practice,className=''}:{practice:Practice;className?:string}){
  const [failed,setFailed]=useState<string|null>(null)
  return <span className={'avatar practice-avatar '+className} aria-hidden="true">{practice.imageUrl&&failed!==practice.imageUrl?<img src={practice.imageUrl} alt="" onError={()=>setFailed(practice.imageUrl!)} decoding="async"/>:initials(practice.name)}</span>
}

export function PracticeImageEditor({practice,busy,save}:{practice:Practice;busy:boolean;save:(image:string|null)=>Promise<boolean>}){
  const input=useRef<HTMLInputElement>(null),pending=useRef(false)
  const [working,setWorking]=useState(false),[error,setError]=useState('')
  async function change(file:File|null){
    if(pending.current||busy)return
    pending.current=true;setWorking(true);setError('')
    try {const image=file?await encodePhoto(file):null;if(!await save(image))setError('Image was not saved. Please retry.')}
    catch(e){setError(e instanceof Error?e.message:'Could not open image.')}
    finally{pending.current=false;setWorking(false);if(input.current)input.current.value=''}
  }
  return <div className="practice-image-editor">
    <PracticeAvatar practice={practice} className="practice-portrait"/>
    <div className="practice-photo-actions">
      <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={e=>{const file=e.currentTarget.files?.[0];if(file)void change(file)}}/>
      <button type="button" className="button photo-button" disabled={busy||working} onClick={()=>input.current?.click()}><ImagePlus size={15}/>{working?'Saving…':practice.imageUrl?'Change photo':'Add photo'}</button>
      {practice.imageUrl&&<button type="button" className="icon-button photo-remove" disabled={busy||working} aria-label="Remove business photo" title="Remove business photo" onClick={()=>void change(null)}><Trash2 size={15}/></button>}
    </div>
    {error&&<p className="form-error" role="alert">{error}</p>}
  </div>
}
