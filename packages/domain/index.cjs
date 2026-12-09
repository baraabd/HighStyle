const { createCipheriv, createDecipheriv, randomBytes, timingSafeEqual } = require('node:crypto');
/** Node-only domain primitives shared by the API and executable local tests. */
function cents(value) {
  if(typeof value!=='string'||!/^(0|[1-9]\d{0,7})(\.\d{1,2})?$/.test(value))throw new RangeError('Invalid decimal money');
  const [whole,fraction='']=value.split('.');return BigInt(whole)*100n+BigInt(fraction.padEnd(2,'0'));
}
function decimal(value){if(typeof value!=='bigint'||value<0n)throw new RangeError('Invalid minor units');return `${value/100n}.${String(value%100n).padStart(2,'0')}`;}
function depositUsd(price,percent){
  if(!Number.isInteger(percent)||percent<10||percent>100)throw new RangeError('Invalid deposit percentage');
  const amount=(cents(price)*BigInt(percent)+50n)/100n;
  if(amount<=0n)throw new RangeError('Deposit is below one cent');return decimal(amount);
}
function csrfEqual(a,b){
  if(typeof a!=='string'||typeof b!=='string'||a.length<24||a.length>128||b.length>128)return false;
  const x=Buffer.from(a),y=Buffer.from(b);return x.length===y.length&&timingSafeEqual(x,y);
}
function encryptionKey(key){if(typeof key!=='string'||!/^[a-f0-9]{64}$/i.test(key))throw new Error('Private-data key must be 32 random bytes encoded as hex');return Buffer.from(key,'hex');}
function sealJSON(value,key){
  const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',encryptionKey(key),iv);
  cipher.setAAD(Buffer.from('highstyle:measurements:v1'));
  const data=Buffer.concat([cipher.update(JSON.stringify(value),'utf8'),cipher.final()]);
  return {version:1,iv:iv.toString('base64'),tag:cipher.getAuthTag().toString('base64'),data:data.toString('base64')};
}
function openJSON(envelope,key){
  if(!envelope||envelope.version!==1||typeof envelope.iv!=='string'||typeof envelope.tag!=='string'||typeof envelope.data!=='string'||envelope.data.length>16384)throw new Error('Invalid private-data envelope');
  const iv=Buffer.from(envelope.iv,'base64'),tag=Buffer.from(envelope.tag,'base64');
  if(iv.length!==12||tag.length!==16)throw new Error('Invalid private-data envelope');
  const decipher=createDecipheriv('aes-256-gcm',encryptionKey(key),iv);decipher.setAAD(Buffer.from('highstyle:measurements:v1'));decipher.setAuthTag(tag);
  return JSON.parse(Buffer.concat([decipher.update(Buffer.from(envelope.data,'base64')),decipher.final()]).toString('utf8'));
}
function assertLocalDatabase(value,kind='development'){
  const u=new URL(value);const names=kind==='test'?['/maison_test']:['/maison_local','/maison_test'];
  if(!['postgresql:','postgres:'].includes(u.protocol)||!['127.0.0.1','localhost','[::1]'].includes(u.hostname)||!names.includes(u.pathname))throw new Error('Refusing non-local or wrong database');
  return true;
}
const manualTransitions=Object.freeze({SUBMITTED:['CANCELLED'],QUOTED:['CANCELLED'],IN_PROGRESS:['QC_PENDING'],QC_PENDING:['SHIPPED'],SHIPPED:['DELIVERED']});
function allowsManualTransition(from,to){return manualTransitions[from]?.includes(to)===true;}

module.exports={cents,decimal,depositUsd,csrfEqual,sealJSON,openJSON,assertLocalDatabase,manualTransitions,allowsManualTransition};
