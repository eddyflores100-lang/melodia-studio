// Each adapter describes one official public API. Credentials never go to a discovery result.
export const gpuPlugins = [
  { id:'ace15', name:'ACE-Step 1.5', host:'ace-music-ace-step-v1-5', endpoint:'generation_wrapper', modes:['voice','instrumental'], build:ace15 },
  { id:'ace', name:'ACE-Step', host:'ace-music-ace-step', endpoint:'__call__', modes:['voice','instrumental'], build:ace },
  { id:'musicgen', name:'MusicGen', host:'facebook-musicgen', endpoint:'predict_batched', modes:['preview'], build:musicgen }
]
export const originOf = plugin => 'https://' + plugin.host + '.hf.space'
const byId = new Map(gpuPlugins.map(p => [p.id,p]))
export function pluginFor(id) {
  const p=byId.get(id)
  if (!p) throw new Error('Plugin desconocido.')
  return p
}
function inputs(params, values) {
  for (const name of Object.keys(values)) {
    if (!params.some(p=>p.parameter_name===name)) throw new Error('El proveedor cambió sus parámetros.')
  }
  return params.map(p=>{
    if (Object.hasOwn(values,p.parameter_name)) return values[p.parameter_name]
    if (!p.parameter_has_default) throw new Error('El proveedor añadió un parámetro obligatorio.')
    return p.parameter_default ?? null
  })
}
function caption(task) {
  return [task.prompt,task.genre,task.mood,task.mode==='voice' ? task.vocal_style : 'instrumental, no vocals'].filter(Boolean).join(', ')
}
function ace15(params, task) {
  const simple=task.mode==='voice' && !task.lyrics.trim()
  const models=params.find(p=>p.parameter_name==='selected_model')?.type?.enum || []
  const turbo=models.includes('acestep-v15-turbo') ? {selected_model:'acestep-v15-turbo'} : {}
  // Gradio marks these four inputs required on the wire. Text-to-music uses
  // empty audio slots, no source codes and no track to extract.
  const emptyInputs={}
  for(const [name,component,value] of [['param_14','Audio',null],['param_17','Audio',null],['param_18','Textbox',''],['param_47','Dropdown',null]]) {
    const input=params.find(p=>p.parameter_name===name)
    if(input?.component===component)emptyInputs[name]=value
  }
  return inputs(params,{...turbo,...emptyInputs,param_32:simple,generation_mode:simple?'simple':'custom',simple_query_input:simple?caption(task):'',simple_vocal_language:task.language,
    param_4:caption(task),param_5:task.mode==='voice'?task.lyrics:'[Instrumental]',param_9:task.language,param_15:task.duration_s,param_16:1})
}
function ace(params, task) {
  if (task.mode==='voice' && !task.lyrics.trim()) throw new Error('Este plugin requiere una letra.')
  return inputs(params,{audio_duration:task.duration_s,prompt:caption(task),lyrics:task.mode==='voice'?task.lyrics:'[instrumental]'})
}
function musicgen(params, task) {
  return inputs(params,{texts:caption(task),melodies:null})
}
// Discover public Gradio Spaces in the selected owner's Hub inventory. Only public
// Spaces with a matching audio contract are used. Private endpoints need another adapter.
export async function ownedPlugins(username,token,fetcher=fetch) {
  const query=new URLSearchParams({author:username,full:'true',limit:'100',sdk:'gradio'})
  const response=await fetcher('https://huggingface.co/api/spaces?'+query,{credentials:'omit',redirect:'error',headers:{Authorization:'Bearer '+token},signal:AbortSignal.timeout(10000)})
  if(!response.ok)throw new Error('Inventario de Spaces no disponible.')
  const spaces=await response.json()
  const result=[]
  for(const space of spaces) {
    if(space.author!==username || space.private || space.sdk!=='gradio' || !/^[a-z0-9-]+$/.test(space.subdomain || '') || !space.id?.startsWith(username+'/'))continue
    const source=[space.cardData?.duplicated_from,space.cardData?.title,space.id,...(space.cardData?.models || [])].filter(Boolean).join(' ').toLowerCase()
    const id=/musicgen/.test(source)?'musicgen':/ace[ _-]?step/.test(source)?(/[v-]?1[.\s-]5/.test(source)?'ace15':'ace'):null
    if(id)result.push({...pluginFor(id),host:space.subdomain,name:space.id})
  }
  return result
}
export async function probe(plugin,task,fetcher=fetch) {
  const url=originOf(plugin)+'/gradio_api/info'
  const response=await fetcher(url,{signal:AbortSignal.timeout(20000),credentials:'omit'})
  if(!response.ok) throw new Error('API no disponible ('+response.status+').')
  const schema=(await response.json()).named_endpoints?.['/'+plugin.endpoint]
  if (!Array.isArray(schema?.parameters) || schema.returns?.[0]?.component!=='Audio') throw new Error('API de audio incompatible.')
  return plugin.build(schema.parameters,task)
}
export function providerMedia(plugin,value) {
  const source=value?.url ?? value?.value?.url
  if(typeof source!=='string' || !source)throw new Error('El plugin terminó sin audio.')
  const url=new URL(source,originOf(plugin))
  if(url.origin!==originOf(plugin) || url.username || url.password || !url.pathname.startsWith('/gradio_api/file='))throw new Error('Ruta de audio no válida.')
  return url.href
}
