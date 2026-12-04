// Magenta basic_rnn, 48..83 MIDI, two 512-unit TensorFlow BasicLSTM cells.
// Input, candidate, forget, output gates are stored in that order in the checkpoint.
const base='https://storage.googleapis.com/magentadata/js/checkpoints/music_rnn/basic_rnn/'
const hashes=[
  'f4b8281261c2914f549fbe9ff5ad46e6c007a5d05f6438dc7ba120734243126e',
  'd12d50840e8e34110b700681b0f7d0a2c96985307b0366b5ac60b73d571c41a1',
  'f40e868468254c659f7cf5300cadbe3dfb061fc5c3724a2ddd9bd490831d73a8',
  '2e5b152a75bc30ba0e4d38175ab307568265f1862e0cdad70d2b9eab521f4281'
]
export async function loadModel(fetcher=fetch) {
  const shards=await Promise.all(hashes.map(async(hash,i)=>{
    const response=await fetcher(base+'group1-shard'+(i+1)+'of4',{credentials:'omit',cache:'force-cache',signal:AbortSignal.timeout(55000)})
    if(!response.ok)throw new Error('No se pudo cargar el modelo de melodía.')
    const data=await response.arrayBuffer()
    const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data)),b=>b.toString(16).padStart(2,'0')).join('')
    if(digest!==hash)throw new Error('La descarga del modelo de melodía está incompleta.')
    return new Uint8Array(data)
  }))
  const bytes=new Uint8Array(shards.reduce((s,a)=>s+a.length,0))
  let offset=0
  for(const shard of shards){bytes.set(shard,offset);offset+=shard.length}
  return unpackModel(new Float32Array(bytes.buffer))
}
export function unpackModel(weights){
  let offset=0
  function take(length){const part=weights.subarray(offset,offset+length);offset+=length;return part}
  const bias1=take(2048),kernel0=take(550*2048),bias0=take(2048),readout=take(512*38),kernel1=take(1024*2048),biasOut=take(38)
  if(offset!==weights.length)throw new Error('Tamaño de modelo incorrecto.')
  return {bias0,kernel0,bias1,kernel1,readout,biasOut}
}
function accumulate(target,kernel,row,value){
  const offset=row*target.length
  for(let j=0;j<target.length;j++)target[j]+=kernel[offset+j]*value
}
const sigmoid=x=>1/(1+Math.exp(-x))
function layer(kernel,bias){
  const cell=new Float32Array(512),hidden=new Float32Array(512),gates=new Float32Array(2048)
  return (input,token)=>{
    gates.set(bias)
    const width=input ? input.length : 38
    if(input){for(let k=0;k<width;k++)accumulate(gates,kernel,k,input[k])}
    else accumulate(gates,kernel,token,1)
    for(let k=0;k<512;k++)accumulate(gates,kernel,width+k,hidden[k])
    for(let j=0;j<512;j++){
      cell[j]=cell[j]*sigmoid(gates[j+1024]+1)+sigmoid(gates[j])*Math.tanh(gates[j+512])
      hidden[j]=Math.tanh(cell[j])*sigmoid(gates[j+1536])
    }
    return hidden
  }
}
export function generatePhrase(model,{primer,steps,random,scale,temperature=.94}){
  const first=layer(model.kernel0,model.bias0),second=layer(model.kernel1,model.bias1)
  const advance=token=>second(first(null,token),0)
  let hidden
  for(const token of primer)hidden=advance(token)
  const tokens=[]
  for(let i=0;i<steps;i++){
    const logits=model.biasOut.slice()
    for(let k=0;k<hidden.length;k++)accumulate(logits,model.readout,k,hidden[k])
    const max=Math.max(...logits)
    const weights=logits.map((x,k)=>k>1 && (!scale.includes((k+46)%12) || k+46<57 || k+46>83) ? 0 : Math.exp((x-max)/temperature))
    let pick=random()*weights.reduce((a,b)=>a+b,0),token=0
    for(let k=0;k<weights.length;k++){pick-=weights[k];if(pick<0){token=k;break}}
    tokens.push(token);hidden=advance(token)
  }
  return tokens
}
