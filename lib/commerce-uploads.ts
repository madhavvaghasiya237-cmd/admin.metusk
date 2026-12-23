import { constants } from "node:fs";
import { lstat, mkdir, open, realpath, unlink } from "node:fs/promises";
import { isAbsolute, join, resolve, sep } from "node:path";
import { createHash, randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { CommerceError, identifier, text } from "./commerce.ts";
import type { CommerceActor } from "./commerce.ts";
import type { CommerceStore } from "./commerce-store.ts";
import { query } from "./commerce-db.ts";
import { isProductImageMime, productImageType } from "./product-image-format.ts";
import { convertProductImage } from "./product-image-convert.ts";

export const uploadLimit=25*1024*1024;
type Upload = {id:string;product_id:string;owner_id:string;name:string;mime:string;size:number;sha256:string;scan_status:"clean"|"quarantined";created_at:string};
export class CommerceUploads {
  private store:CommerceStore;
  private root:string;
  private scanner:string;
  constructor(store:CommerceStore,root:string,scanner=""){this.store=store;this.root=resolve(root);this.scanner=scanner;}
  private async directory(){
    for(const disallowed of [resolve("public"),resolve(".next")])if(this.root===disallowed||this.root.startsWith(disallowed+sep))throw new CommerceError("Upload storage must be outside public and build folders.",503);
    await mkdir(this.root,{recursive:true,mode:0o700});const actual=await realpath(this.root);
    // Storage is provisioned at runtime; never trace private files into a deployment.
    for(const folder of ["public",".next"]){const disallowed=await realpath(/* turbopackIgnore: true */ resolve(/* turbopackIgnore: true */ folder)).catch(()=>resolve(/* turbopackIgnore: true */ folder));if(actual===disallowed||actual.startsWith(disallowed+sep))throw new CommerceError("Upload storage must be outside public and build folders.",503);}
    if((await lstat(this.root)).isSymbolicLink())throw new CommerceError("Upload storage must not use a symlink.",503);return actual;
  }
  private async scan(path:string):Promise<"clean"|"quarantined">{
    if(!this.scanner)return "quarantined";
    if(!isAbsolute(this.scanner))throw new CommerceError("Configure an absolute ClamAV scanner executable path.",503);
    return new Promise((resolveScan,reject)=>{const child=spawn(this.scanner,["--no-summary","--",path],{stdio:"ignore",timeout:60000});child.once("error",()=>reject(new CommerceError("Malware scanner unavailable; the upload was not accepted.",503)));child.once("exit",code=>code===0?resolveScan("clean"):reject(new CommerceError("The file did not pass malware scanning.",422)));});
  }
  async list(productId:string){return this.store.db.run(c=>query<Upload>(c,"SELECT * FROM metusk_upload WHERE product_id=$1 AND NOT EXISTS(SELECT 1 FROM metusk_product_image_removal r WHERE r.upload_id=metusk_upload.id) ORDER BY CASE WHEN id=(SELECT upload_id FROM metusk_product_cover WHERE product_id=$1) THEN 0 ELSE 1 END,created_at DESC,id",[identifier(productId)]));}
  async removeImages(productId:string,namesValue:unknown,actor:CommerceActor){
    if(actor.role!=="admin")throw new CommerceError("Administrator access is required.",403);
    identifier(productId);
    if(!Array.isArray(namesValue)||!namesValue.length)throw new CommerceError("Choose images to remove.");
    const names=new Set(namesValue.map(value=>text(value,"image filename",150).toLowerCase()));
    return this.store.db.run(async c=>{
      const [product]=await query(c,"SELECT id FROM metusk_catalog_product WHERE id=$1",[productId]);if(!product)throw new CommerceError("Product not found.",404);
      const images=await query<Upload>(c,"SELECT * FROM metusk_upload WHERE product_id=$1 AND mime LIKE 'image/%' AND mime<>'image/avif'",[productId]);
      if([...names].some(name=>!images.some(image=>image.name.toLowerCase()===name)))throw new CommerceError("Image not found for this product. Reload before saving.",404);
      // Keep private files available to existing purchases when removing gallery images.
      for(const image of images.filter(image=>names.has(image.name.toLowerCase()))){
        await query(c,"INSERT INTO metusk_product_image_removal(upload_id,removed_at) VALUES($1,$2) ON CONFLICT DO NOTHING",[image.id,new Date().toISOString()]);
        await this.store.audit(c,actor.id,"image.removed",image.id,image.name);
      }
      return {removed:true};
    },true);
  }
  async available(customerId:string){return this.store.db.run(c=>query<{id:string;productId:string;name:string;mime:string;size:number}>(c,`SELECT DISTINCT f.id,f.product_id AS "productId",f.name,f.mime,f.size FROM metusk_upload f JOIN metusk_license l ON l.product_id=f.product_id JOIN metusk_order o ON o.id=l.order_id JOIN metusk_payment p ON p.order_id=o.id WHERE l.customer_id=$1 AND f.scan_status='clean' AND l.revoked_at IS NULL AND l.issued_at<=$2 AND l.expires_at>$2 AND o.status='Paid' AND p.operation='idle' ORDER BY f.name,f.id`,[customerId,new Date().toISOString()]));}
  async upload(productId:string,actor:CommerceActor,bytes:Uint8Array,nameValue:unknown,mimeValue:string){
    identifier(productId);let name=text(nameValue,"filename",150);
    if(/[\\/<>:"|?*]/.test(name)||name==="."||name==="..")throw new CommerceError("Use a filename without path or special characters.");
    if(!bytes.length||bytes.length>uploadLimit)throw new CommerceError("Upload a file no larger than 25 MB.",413);
    const b=Buffer.from(bytes);let mime=mimeValue.toLowerCase(),imageType:string|null;
    try{imageType=productImageType(bytes.subarray(0,65536),name,mime);}catch(error){throw new CommerceError((error as Error).message,415);}
    const valid=(imageType!==null&&imageType===mime)||(mime==="application/pdf"&&b.subarray(0,5).toString()==="%PDF-"&&/\.pdf$/i.test(name))||(mime==="application/zip"&&b.subarray(0,4).equals(Buffer.from([80,75,3,4]))&&/\.zip$/i.test(name));
    if(!valid)throw new CommerceError("Upload a supported image, PDF or ZIP with a matching file type and extension. AVIF is not allowed.",415);
    if(mime==="image/tiff"||mime==="image/svg+xml"){const converted=await convertProductImage(bytes,name,mime);bytes=converted.bytes;name=converted.name;mime=converted.mime;}
    await this.store.db.run(async c=>{const [p]=await query<{seller_id:string|null}>(c,"SELECT s.seller_id FROM metusk_catalog_product p LEFT JOIN metusk_product_seller s ON s.product_id=p.id WHERE p.id=$1",[productId]);if(!p||actor.role!=="admin"&&p.seller_id!==actor.id)throw new CommerceError("Product not found.",404);});
    const id=randomUUID(),path=join(await this.directory(),id);let saved=false;
    try{
      const file=await open(path,"wx",0o600);try{await file.writeFile(bytes);await file.sync();}finally{await file.close();}
      const status=await this.scan(path);
      await this.store.db.run(async c=>{const [p]=await query<{seller_id:string|null}>(c,"SELECT s.seller_id FROM metusk_catalog_product p LEFT JOIN metusk_product_seller s ON s.product_id=p.id WHERE p.id=$1",[productId]);if(!p||actor.role!=="admin"&&p.seller_id!==actor.id)throw new CommerceError("Product ownership changed. Reopen before uploading.",409);
        await query(c,"INSERT INTO metusk_upload(id,product_id,owner_id,name,mime,size,sha256,scan_status,created_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)",[id,productId,actor.id,name,mime,bytes.length,createHash("sha256").update(bytes).digest("hex"),status,new Date().toISOString()]);
        if(isProductImageMime(mime))await query(c,"INSERT INTO metusk_product_cover(product_id,upload_id) VALUES($1,$2) ON CONFLICT(product_id) DO UPDATE SET upload_id=$2",[productId,id]);
        await this.store.audit(c,actor.id,"file.uploaded",id,status);},true);saved=true;
      return {id,name,mime,size:bytes.length,scanStatus:status};
    }finally{if(!saved)await unlink(path).catch(()=>{});}
  }
  async rescan(id:string,actor:CommerceActor){
    const path=join(await this.directory(),identifier(id)),status=await this.scan(path);if(status!=="clean")throw new CommerceError("Configure the malware scanner before releasing this upload.",503);
    await this.store.db.run(async c=>{const rows=await query(c,"UPDATE metusk_upload SET scan_status='clean' WHERE id=$1 RETURNING id",[id]);if(!rows.length)throw new CommerceError("File not found.",404);await this.store.audit(c,actor.id,"file.scanned",id);},true);return {id,scanStatus:status};
  }
  async preview(id:string,actor:CommerceActor){
    if(actor.role!=="admin")throw new CommerceError("Administrator access is required.",403);
    const file=await this.download(id,actor);
    if(file.upload.scan_status!=="clean"||!isProductImageMime(file.upload.mime))throw new CommerceError("Image preview not available.",404);
    return file;
  }
  async download(id:string,actor:CommerceActor,customerId?:string){
    const upload=await this.store.db.run(async c=>{const [file]=await query<Upload>(c,"SELECT * FROM metusk_upload WHERE id=$1",[identifier(id)]);if(!file)throw new CommerceError("File not found.",404);
      const [owner]=await query<{seller_id:string}>(c,"SELECT seller_id FROM metusk_product_seller WHERE product_id=$1",[file.product_id]);
      if(actor.role!=="admin"&&owner?.seller_id!==actor.id){
        if(file.scan_status!=="clean"||!customerId)throw new CommerceError("File not available.",404);
        const eligible=await query(c,"SELECT l.id FROM metusk_license l JOIN metusk_order o ON o.id=l.order_id JOIN metusk_payment p ON p.order_id=o.id WHERE l.customer_id=$1 AND l.product_id=$2 AND l.revoked_at IS NULL AND l.issued_at<=$3 AND l.expires_at>$3 AND o.status='Paid' AND p.operation='idle' LIMIT 1",[customerId,file.product_id,new Date().toISOString()]);if(!eligible.length)throw new CommerceError("A paid purchase with a valid licence is required.",403);
      }
      await this.store.audit(c,actor.id,"file.downloaded",id);return file;
    },true);
    const file=await open(join(await this.directory(),id),constants.O_RDONLY|constants.O_NOFOLLOW);
    try{const stat=await file.stat();if(!stat.isFile()||stat.size!==upload.size)throw new CommerceError("File integrity check failed.",503);const bytes=await file.readFile();if(createHash("sha256").update(bytes).digest("hex")!==upload.sha256)throw new CommerceError("File integrity check failed.",503);return {upload,bytes};}finally{await file.close();}
  }
}
