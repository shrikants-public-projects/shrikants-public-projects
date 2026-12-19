import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import { requireLocal } from './crm.mjs'

export const maxImageBytes=320*1024
export const imageBodyLimit=Math.ceil(maxImageBytes/3)*4+64

// Accept only a bounded, single-frame WebP produced by the browser's canvas.
// A fixed MIME type and no external URLs keep image content out of agent tools.
function decodeImage(encoded) {
  requireLocal(/^[A-Za-z0-9+/]+={0,2}$/.test(encoded),400,'Invalid image encoding.')
  const data=Buffer.from(encoded,'base64')
  requireLocal(data.toString('base64')===encoded&&data.length<=maxImageBytes&&data.length>=30,400,'Invalid image or image too large.')
  requireLocal(data.toString('ascii',0,4)==='RIFF'&&data.toString('ascii',8,12)==='WEBP'&&data.readUInt32LE(4)===data.length-8,400,'Upload a valid WebP image.')
  const kind=data.toString('ascii',12,16),length=data.readUInt32LE(16)
  requireLocal(length+20+(length%2)===data.length,400,'Upload a single-frame WebP image.')
  let width=0,height=0
  if(kind==='VP8 '&&length>=10&&data[23]===0x9d&&data[24]===1&&data[25]===0x2a&&!(data[20]&1)){
    width=data.readUInt16LE(26)&0x3fff;height=data.readUInt16LE(28)&0x3fff
  }else if(kind==='VP8L'&&length>=5&&data[20]===0x2f){
    const bits=data.readUInt32LE(21);width=(bits&0x3fff)+1;height=((bits>>>14)&0x3fff)+1
  }
  requireLocal(width>0&&height>0&&width<=640&&height<=640,400,'Image dimensions must be 640 pixels or smaller.')
  return data
}
export function changePracticeImage(db,id,input){
  requireLocal(db.prepare('SELECT id FROM customers WHERE id=?').get(id),404,'Practice not found.')
  const {image}=z.strictObject({image:z.string().max(imageBodyLimit).nullable()}).parse(input)
  if(image===null){db.prepare('DELETE FROM practice_images WHERE practice_id=?').run(id);return}
  const data=decodeImage(image)
  db.prepare('INSERT INTO practice_images VALUES (?,?,?) ON CONFLICT(practice_id) DO UPDATE SET revision=excluded.revision,data=excluded.data').run(id,randomUUID(),data)
}
