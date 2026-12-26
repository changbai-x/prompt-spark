import {test} from 'node:test'
import assert from 'node:assert/strict'
import {run, draftFrom, request} from './main.mjs'
const thread = {id:'t1', model:'demo:model'}
function setup(overrides={}) {
  const calls=[]
  const env={
    active:async()=>thread, draft:()=> '写个 200 字简介', input:async()=>null,
    polish:async(...args)=>{calls.push(args);return '请写一篇 200 字的简介。'},
    approve:async()=>true, apply:url=>calls.push(url), ...overrides
  }
  return {calls, click:run(env)}
}
test('当前模型、原文和草稿链接',async()=>{
  const {click,calls}=setup()
  await click()
  assert.deepEqual(calls[0],['demo:model','写个 200 字简介'])
  assert.equal(calls.length,2)
  const u=new URL(calls[1])
  assert.equal(u.host,'compose')
  assert.equal(u.searchParams.get('thread'),'t1')
  assert.equal(u.searchParams.get('text'),'请写一篇 200 字的简介。')
})
for(const [name,options,count] of [
  ['空白',{draft:()=> ' '},0],
  ['取消输入',{draft:()=>''},0],
  ['取消采用',{approve:()=>false},1],
  ['切换会话',{active:(i=>()=>i++>=2?{...thread,id:'t2'}:thread)(0)},1],
  ['切换模型',{active:(i=>()=>i++>=2?{...thread,model:'other'}:thread)(0)},1],
  ['草稿变化',{draft:(i=>()=>i++>=2?'新内容':'原文')(0)},1],
  ['空响应',{polish:()=>''},0]
]) test(name,async()=>{
  const {click,calls}=setup(options)
  await click()
  assert.equal(calls.length,count)
})
test('连点',async()=>{
 const {click,calls}=setup()
 await Promise.all([click(),click()])
 assert.equal(calls.length,2)
})
test('仅读取匹配的纯文本',()=>{
 assert.equal(draftFrom({'alma.threadDrafts':'{"t1":"A","t2":"B"}'},'t1'),'A')
 assert.equal(draftFrom({},'t1'),'')
})
test('不指定工具或会话上下文',()=>{
 const body=request('demo:m','原文')
 assert.deepEqual(body.tools,[])
 assert.equal(body.model,'demo:m')
 assert.equal(body.messages[1].content,'原文')
 assert.equal(body.threadId,undefined)
})
