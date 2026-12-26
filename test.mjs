import {test} from 'node:test'
import assert from 'node:assert/strict'
import {run, draftFrom, request, composeUrl} from './main.mjs'

const thread = {id:'t1', model:'demo:model'}

function setup(overrides={}) {
  const calls=[]
  const notices=[]
  const env={
    active:async()=>thread,
    draft:()=>'写个 200 字简介',
    input:async()=>null,
    polish:async(...args)=>{calls.push(args);return '请写一篇 200 字的简介。'},
    approve:async()=>true,
    apply:async url=>{calls.push(url);return true},
    warn:(message,type='info')=>{notices.push({message,type})},
    ...overrides
  }
  return {calls, notices, click:run(env)}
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

test('composeUrl 使用 %20 编码空格并完整保留特殊字符',()=>{
  const raw='hello world & a+b=c #tag %20\n第二行 🚀'
  const url=composeUrl('t1',raw)
  assert.ok(url.startsWith('alma://compose?thread=t1&text='))
  assert.ok(!url.split('text=')[1].includes('+'))
  assert.ok(url.includes('hello%20world'))
  const u=new URL(url)
  assert.equal(u.searchParams.get('thread'),'t1')
  assert.equal(u.searchParams.get('text'),raw)
})

test('composeUrl 拒绝过长链接避免系统截断',()=>{
  assert.throws(()=>composeUrl('t1','x'.repeat(20000)),/过长/)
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

test('缓存草稿仅含空白时仍弹出粘贴输入框',async()=>{
  let inputCalled=false
  const {click,calls}=setup({
    draft:()=>'   \n\t ',
    input:async()=>{inputCalled=true;return '粘贴的提示词'}
  })
  await click()
  assert.equal(inputCalled,true)
  assert.deepEqual(calls[0],['demo:model','粘贴的提示词'])
  assert.equal(calls.length,2)
})

test('polish 返回非字符串时提示错误且不崩溃',async()=>{
  const {click,calls,notices}=setup({polish:async()=>({bad:true})})
  await click()
  assert.equal(calls.length,0)
  assert.ok(notices.some(n=>n.type==='error' || /未返回/.test(n.message)))
})

test('润色结果与原文一致时跳过确认框并提示',async()=>{
  let approved=false
  const {click,calls,notices}=setup({
    draft:()=>'写一首诗',
    polish:async()=>'  写一首诗  ',
    approve:async()=>{approved=true;return true}
  })
  await click()
  assert.equal(approved,false)
  assert.equal(calls.length,0)
  assert.ok(notices.some(n=>/一致/.test(n.message)))
})

test('apply 返回 false 时提示未能回填',async()=>{
  const {click,notices}=setup({
    apply:async()=>false
  })
  await click()
  assert.ok(notices.some(n=>n.type==='error' && /回填/.test(n.message)))
})

test('apply 抛错时展示可读原因并标记 error',async()=>{
  const {click,notices}=setup({
    apply:async()=>{throw new Error('scheme handler missing')}
  })
  await click()
  assert.ok(notices.some(n=>n.type==='error' && n.message.includes('scheme handler missing')))
})

test('连点',async()=>{
  const {click,calls,notices}=setup({
    polish:async(...args)=>{
      calls.push(args)
      await new Promise(r=>setTimeout(r,15))
      return '请写一篇 200 字的简介。'
    }
  })
  await Promise.all([click(),click()])
  assert.equal(calls.length,2)
  assert.ok(notices.some(n=>/正在润色/.test(n.message)))
})

test('连点失败后 busy 复位可重试',async()=>{
  let count=0
  const {click,calls}=setup({
    polish:async(...args)=>{
      count++
      if(count===1) throw new Error('boom')
      calls.push(args)
      return '请写一篇 200 字的简介。'
    }
  })
  await click()
  await click()
  assert.equal(calls.length,2)
})

test('draftFrom 仅读取匹配的纯文本并防畸形输入',()=>{
  assert.equal(draftFrom({'alma.threadDrafts':'{"t1":"A","t2":"B"}'},'t1'),'A')
  assert.equal(draftFrom({'alma.threadDrafts':{t1:'OBJ'}},'t1'),'OBJ')
  assert.equal(draftFrom({},'t1'),'')
  assert.equal(draftFrom(null,'t1'),'')
  assert.equal(draftFrom(undefined,'t1'),'')
  assert.equal(draftFrom({'alma.threadDrafts':'{invalid json'},'t1'),'')
  assert.equal(draftFrom({'alma.threadDrafts':'null'},'t1'),'')
  assert.equal(draftFrom({'alma.threadDrafts':'["a","b"]'},'0'),'')
  assert.equal(draftFrom({'alma.threadDrafts':{t1:123}},'t1'),'')
  assert.equal(draftFrom({'alma.threadDrafts':{t1:'A'}},'toString'),'')
  assert.equal(draftFrom({'alma.threadDrafts':{t1:'A'}},''),'')
  assert.equal(draftFrom({'alma.threadDrafts':{t1:'A'}},null),'')
})

test('不指定工具或会话上下文',()=>{
  const body=request('demo:m','原文')
  assert.deepEqual(body.tools,[])
  assert.equal(body.model,'demo:m')
  assert.equal(body.messages[1].content,'原文')
  assert.equal(body.threadId,undefined)
})
