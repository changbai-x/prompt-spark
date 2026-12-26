import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,mkdtempSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {run, draftFrom, request, composeUrl, resolvePort, extractCompletionText, polish, activate, instruction, checkPreservedTokens, formatMissingWarning, loadPresets, resolveInstruction} from './main.mjs'
import {INSTRUCTION, PROMPT_MODES, getInstruction, normalizeBaseUrl, buildCompletionsUrl, buildPolishPayload, polishWithConfig} from './extension/core.mjs'
import {matchAdapter, findComposer, readComposerText, writeComposerText, PLATFORM_ADAPTERS} from './extension/adapters.mjs'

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
  assert.deepEqual(calls[0],['demo:model','写个 200 字简介',{instruction:instruction}])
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
  assert.deepEqual(calls[0],['demo:model','粘贴的提示词',{instruction:instruction}])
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

test('resolvePort 校验端口范围并回退默认 23001',()=>{
  assert.equal(resolvePort(undefined),23001)
  assert.equal(resolvePort(''),23001)
  assert.equal(resolvePort('24000'),24000)
  assert.equal(resolvePort('abc'),23001)
  assert.equal(resolvePort('0'),23001)
  assert.equal(resolvePort('70000'),23001)
  assert.equal(resolvePort('23001.5'),23001)
})

test('extractCompletionText 安全解析响应并拒绝畸形结构',()=>{
  assert.equal(extractCompletionText({choices:[{message:{content:'结果'}}]}),'结果')
  assert.throws(()=>extractCompletionText(null),/响应格式/)
  assert.throws(()=>extractCompletionText({choices:[]}),/响应格式/)
  assert.throws(()=>extractCompletionText({choices:[{message:{content:null}}]}),/响应格式/)
  assert.throws(()=>extractCompletionText({choices:[{message:{}}]}),/响应格式/)
})

test('polish HTTP 通道携带模型与文本并返回内容',async()=>{
  let seenUrl, seenInit
  const result=await polish('openai:gpt-test','帮我写个通知',{
    port:24567,
    fetchFn:async(url,init)=>{
      seenUrl=url
      seenInit=init
      return new Response(JSON.stringify({choices:[{message:{content:'请撰写一则通知。'}}]}),{status:200,headers:{'Content-Type':'application/json'}})
    }
  })
  assert.equal(seenUrl,'http://127.0.0.1:24567/api/chat/completions')
  assert.equal(seenInit.method,'POST')
  assert.equal(seenInit.redirect,'error')
  assert.equal(JSON.parse(seenInit.body).model,'openai:gpt-test')
  assert.equal(result,'请撰写一则通知。')
})

test('polish HTTP 非 2xx 时保留服务端错误信息',async()=>{
  await assert.rejects(
    ()=>polish('openai:gpt-test','原文',{
      fetchFn:async()=>new Response(JSON.stringify({error:{message:'quota exceeded'}}),{status:429})
    }),
    /HTTP 429.*quota exceeded/
  )
})

test('polish HTTP 返回非 JSON 时给出可读错误',async()=>{
  await assert.rejects(
    ()=>polish('openai:gpt-test','原文',{
      fetchFn:async()=>new Response('<html>502 Bad Gateway</html>',{status:200})
    }),
    /JSON/
  )
})

test('polish codex-acp 校验模型名、传递参数与取消信号',async()=>{
  await assert.rejects(()=>polish('codex-acp:','原文'),/无效/)
  await assert.rejects(()=>polish('codex-acp:bad model','原文'),/无效/)
  const ac=new AbortController()
  let capturedArgs, capturedOpts, capturedInput
  const mockExec=(cmd,args,opts,cb)=>{
    assert.equal(cmd,'codex')
    capturedArgs=args
    capturedOpts=opts
    const stdin={
      on(){},
      end(data){
        capturedInput=data
        queueMicrotask(()=>cb(null,'改写后的文本\n',''))
      }
    }
    return {stdin}
  }
  const out=await polish('codex-acp:gpt-6.3-astra','帮我润色',{
    execFileFn:mockExec,
    signal:ac.signal
  })
  assert.equal(out,'改写后的文本\n')
  assert.ok(capturedArgs.includes('read-only'))
  assert.ok(capturedArgs.includes('--ephemeral'))
  assert.equal(capturedArgs[capturedArgs.indexOf('-m')+1],'gpt-6.3-astra')
  assert.equal(capturedOpts.signal,ac.signal)
  assert.ok(capturedInput.includes(JSON.stringify('帮我润色')))
})

test('polish codex-acp 失败时携带 stderr 关键信息',async()=>{
  const mockExec=(_cmd,_args,_opts,cb)=>{
    return {stdin:{on(){},end(){queueMicrotask(()=>cb(new Error('exit 1'),'','not logged in'))}}}
  }
  await assert.rejects(
    ()=>polish('codex-acp:gpt-6.3-astra','原文',{execFileFn:mockExec}),
    /not logged in/
  )
})

test('run 支持在外部 signal 已中止或执行中中止时静默停止',async()=>{
  const ac=new AbortController()
  let receivedSignal
  const {click,calls,notices}=setup({
    signal:ac.signal,
    polish:async(_model,_text,options)=>{
      receivedSignal=options?.signal
      ac.abort()
      throw Object.assign(new Error('aborted'),{name:'AbortError'})
    }
  })
  await click()
  assert.equal(receivedSignal,ac.signal)
  assert.equal(calls.length,0)
  assert.ok(!notices.some(n=>n.type==='error'))
})

test('未选择会话或模型时给出 warning 且不调用润色',async()=>{
  for(const activeVal of [null,{id:'t1'},{model:'demo:m'}]){
    const {click,calls,notices}=setup({active:async()=>activeVal})
    await click()
    assert.equal(calls.length,0)
    assert.ok(notices.some(n=>n.type==='warning' && /会话和模型/.test(n.message)))
  }
})

test('activate 注册右侧星标与命令并在 dispose 时完整清理',()=>{
  const events=[]
  const item={
    icon:'',tooltip:'',command:'',
    show(){events.push('item.show')},
    dispose(){events.push('item.dispose')}
  }
  let registered
  const ctx={
    id:'prompt-spark',
    ui:{
      createStatusBarItem(opts){events.push(opts);return item},
      showInputBox:async()=>null,
      showConfirmDialog:async()=>false,
      openExternal:async()=>true,
      showNotification(){}
    },
    chat:{getActiveThread:async()=>thread},
    commands:{
      register(name,spec){
        registered={name,spec}
        return {dispose(){events.push('cmd.dispose')}}
      }
    },
    logger:{error(){}}
  }
  const handle=activate(ctx)
  assert.deepEqual(events[0],{id:'spark',alignment:'right',priority:10})
  assert.equal(item.command,'prompt-spark.polish')
  assert.equal(registered.name,'polish')
  assert.ok(events.includes('item.show'))
  assert.ok(item.icon.includes('<svg'))
  handle.dispose()
  assert.ok(events.includes('item.dispose'))
  assert.ok(events.includes('cmd.dispose'))
})

test('polish 拒绝空模型名或空文本',async()=>{
  await assert.rejects(()=>polish('','原文'),/模型/)
  await assert.rejects(()=>polish('demo:m','   '),/为空/)
})

test('Alma 与浏览器扩展共用完全一致的润色指令',()=>{
  assert.equal(INSTRUCTION,instruction)
})

test('matchAdapter 准确匹配多平台与子域名并兜底 generic',()=>{
  assert.equal(matchAdapter('chatgpt.com').id,'chatgpt')
  assert.equal(matchAdapter('chat.openai.com').id,'chatgpt')
  assert.equal(matchAdapter('grok.com').id,'grok')
  assert.equal(matchAdapter('x.com').id,'grok')
  assert.equal(matchAdapter('chat.deepseek.com').id,'deepseek')
  assert.equal(matchAdapter('claude.ai').id,'claude')
  assert.equal(matchAdapter('gemini.google.com').id,'gemini')
  assert.equal(matchAdapter('antigravity.google').id,'antigravity')
  assert.equal(matchAdapter('app.antigravity.google').id,'antigravity')
  assert.equal(matchAdapter('www.perplexity.ai').id,'perplexity')
  assert.equal(matchAdapter('kimi.moonshot.cn').id,'kimi')
  assert.equal(matchAdapter('example.com').id,'generic')
  assert.equal(matchAdapter('').id,'generic')
  assert.ok(PLATFORM_ADAPTERS.length>=8)
})

test('findComposer 忽略隐藏/禁用框并能回退到 generic 选择器',()=>{
  const hidden={tagName:'TEXTAREA',disabled:false,readOnly:false,getBoundingClientRect:()=>({width:10,height:10})}
  const disabled={tagName:'TEXTAREA',disabled:true,readOnly:false,getBoundingClientRect:()=>({width:300,height:80})}
  const valid={tagName:'TEXTAREA',disabled:false,readOnly:false,getBoundingClientRect:()=>({width:400,height:96})}
  const doc={
    querySelectorAll(sel){
      if(sel==='#chat-input') return [hidden,disabled]
      if(sel==='textarea') return [hidden,valid]
      return []
    }
  }
  const found=findComposer(doc,'chat.deepseek.com')
  assert.equal(found?.adapter.id,'deepseek')
  assert.equal(found?.element,valid)
})

test('readComposerText 与 writeComposerText 兼容 textarea 与 contenteditable',()=>{
  class MockInputEvent extends Event{
    constructor(type,init){
      super(type,init)
      this.inputType=init?.inputType
      this.data=init?.data
    }
  }
  const events=[]
  const textarea={
    tagName:'TEXTAREA',
    value:'旧草稿',
    focus(){events.push('focus')},
    dispatchEvent(ev){events.push(ev.type)},
    ownerDocument:{defaultView:{Event,InputEvent:MockInputEvent}}
  }
  assert.equal(readComposerText(textarea),'旧草稿')
  assert.equal(writeComposerText(textarea,'新草稿'),true)
  assert.equal(textarea.value,'新草稿')
  assert.ok(events.includes('focus'))
  assert.ok(events.includes('input'))
  assert.ok(events.includes('change'))

  const ceEvents=[]
  const editable={
    tagName:'DIV',
    isContentEditable:true,
    innerText:'旧富文本',
    textContent:'旧富文本',
    focus(){ceEvents.push('focus')},
    dispatchEvent(ev){ceEvents.push(ev.type)},
    ownerDocument:{defaultView:{Event,InputEvent:MockInputEvent}}
  }
  assert.equal(readComposerText(editable),'旧富文本')
  assert.equal(writeComposerText(editable,'新富文本'),true)
  assert.equal(editable.textContent,'新富文本')
  assert.ok(ceEvents.includes('input'))
})

test('extension core 校验 API URL、构造请求并正确处理响应与错误',async()=>{
  assert.equal(normalizeBaseUrl('http://127.0.0.1:3425/v1/'),'http://127.0.0.1:3425/v1')
  assert.equal(buildCompletionsUrl('http://127.0.0.1:3425/v1'),'http://127.0.0.1:3425/v1/chat/completions')
  assert.equal(buildCompletionsUrl('https://api.example.com/v1/chat/completions'),'https://api.example.com/v1/chat/completions')
  assert.throws(()=>normalizeBaseUrl('javascript:alert(1)'),/http/)
  assert.throws(()=>normalizeBaseUrl('not-a-url'),/无效/)
  assert.equal(buildPolishPayload('demo','你好').messages[0].content,INSTRUCTION)

  let capturedAuth
  const out=await polishWithConfig('帮我改一下',{
    apiBaseUrl:'https://api.example.com/v1',
    apiKey:'test-key-placeholder',
    model:'m1'
  },{
    fetchFn:async(_url,init)=>{
      capturedAuth=init.headers.Authorization
      return new Response(JSON.stringify({choices:[{message:{content:[{type:'text',text:'请帮我优化这段表达。'}]}}]}),{status:200})
    }
  })
  assert.equal(capturedAuth,'Bearer test-key-placeholder')
  assert.equal(out,'请帮我优化这段表达。')

  await assert.rejects(
    ()=>polishWithConfig('原文',{apiBaseUrl:'http://127.0.0.1:3425/v1'},{
      fetchFn:async()=>new Response(JSON.stringify({error:{message:'bad api key'}}),{status:401})
    }),
    /HTTP 401: bad api key/
  )
})

test('presets.json 与 Alma、扩展三种模式指令完全一致',()=>{
  const presets=JSON.parse(readFileSync(new URL('./presets.json',import.meta.url),'utf8'))
  assert.equal(presets.defaultMode,'concise')
  assert.equal(presets.modes.concise.instruction,instruction)
  for(const [key,spec] of Object.entries(presets.modes)){
    assert.equal(PROMPT_MODES[key]?.instruction,spec.instruction,`扩展模式 ${key} 与 presets.json 不一致`)
    assert.equal(getInstruction(key),spec.instruction)
  }
  assert.equal(getInstruction('unknown'),instruction)
})

test('loadPresets 读取并校验 presets.json，畸形输入返回 null',()=>{
  const ok=loadPresets(new URL('./presets.json',import.meta.url))
  assert.equal(ok?.defaultMode,'concise')
  assert.ok(ok?.modes?.debug?.instruction)
  assert.equal(loadPresets(join('/nonexistent','presets.json')),null)
  const badDir=mkdtempSync(join(tmpdir(),'ps-presets-'))
  const badPath=join(badDir,'presets.json')
  writeFileSync(badPath,'{invalid json')
  assert.equal(loadPresets(badPath),null)
  writeFileSync(badPath,JSON.stringify({defaultMode:'concise',modes:{concise:{}}}))
  assert.equal(loadPresets(badPath),null)
})

test('resolveInstruction 按模式取词并安全回退',()=>{
  const presets=loadPresets(new URL('./presets.json',import.meta.url))
  assert.equal(resolveInstruction(presets,'concise'),instruction)
  assert.equal(resolveInstruction(presets,'debug'),presets.modes.debug.instruction)
  assert.equal(resolveInstruction(presets,'not-exist'),instruction)
  assert.equal(resolveInstruction(presets,null),instruction)
  assert.equal(resolveInstruction(null,'debug'),instruction)
  assert.equal(resolveInstruction({defaultMode:'structured',modes:{structured:{instruction:'结构化词'}}},'x'),'结构化词')
})

test('request/polish 支持注入自定义系统指令',async()=>{
  const body=request('demo:m','原文','自定义系统词')
  assert.equal(body.messages[0].content,'自定义系统词')
  assert.equal(body.messages[1].content,'原文')

  let seenBody
  await polish('demo:m','原文',{
    instruction:'排障指令',
    fetchFn:async(_url,init)=>{
      seenBody=JSON.parse(init.body)
      return new Response(JSON.stringify({choices:[{message:{content:'结果'}}]}),{status:200})
    }
  })
  assert.equal(seenBody.messages[0].content,'排障指令')
})

test('run 将当前模式的指令传给 polish',async()=>{
  let receivedInstruction
  const {click}=setup({
    instruction:()=>'结构化任务单指令',
    polish:async(_model,_text,options)=>{
      receivedInstruction=options?.instruction
      return '改写结果'
    }
  })
  await click()
  assert.equal(receivedInstruction,'结构化任务单指令')
})

test('extension/presets.json 与根目录 presets.json 完全一致',()=>{
  const root=JSON.parse(readFileSync(new URL('./presets.json',import.meta.url),'utf8'))
  const ext=JSON.parse(readFileSync(new URL('./extension/presets.json',import.meta.url),'utf8'))
  assert.deepEqual(ext,root)
})

test('Alma run 在结果遗漏关键信息时向 approve 传递告警',async()=>{
  let receivedMeta
  const {click}=setup({
    draft:()=>'请修复 https://example.com/a 的 `foo()` 在 429 时的错误',
    polish:async()=>'请排查报错原因。',
    approve:async(_result,meta)=>{receivedMeta=meta;return false}
  })
  await click()
  assert.equal(receivedMeta?.missing?.hasMissing,true)
  assert.ok(receivedMeta?.warning?.includes('链接 1 项'))
  assert.ok(receivedMeta?.warning?.includes('foo()'))
  assert.ok(formatMissingWarning(receivedMeta.missing).includes('429'))
})

test('findComposer 在 x.com/twitter.com 仅限 /i/grok 路径挂载',()=>{
  const valid={tagName:'TEXTAREA',disabled:false,readOnly:false,getBoundingClientRect:()=>({width:400,height:96})}
  const doc={querySelectorAll:sel=>sel==='form textarea'?[valid]:[]}
  assert.equal(findComposer(doc,'x.com','/home'),null)
  assert.equal(findComposer(doc,'x.com','/messages'),null)
  assert.equal(findComposer(doc,'twitter.com','/search'),null)
  assert.equal(findComposer(doc,'x.com','/i/grok')?.adapter.id,'grok')
  assert.equal(findComposer(doc,'grok.com','/')?.adapter.id,'grok')
})

test('buildPolishPayload 支持按 mode 选择系统提示词',()=>{
  assert.equal(buildPolishPayload('demo','原文','debug').messages[0].content,getInstruction('debug'))
  assert.equal(buildPolishPayload('demo','原文','structured').messages[0].content,getInstruction('structured'))
})

test('checkPreservedTokens 检出遗漏的 URL、行内代码与版本号/数字',()=>{
  const orig='检查 https://example.com/a 中的 `run_job()` 在 v0.6.1 报 502 错误'
  const ok='请排查 https://example.com/a 里 `run_job()` 在 v0.6.1 返回 502 的原因。'
  const bad='请排查接口报错原因。'
  assert.equal(checkPreservedTokens(orig,ok).hasMissing,false)
  const miss=checkPreservedTokens(orig,bad)
  assert.equal(miss.hasMissing,true)
  assert.deepEqual(miss.urls,['https://example.com/a'])
  assert.deepEqual(miss.code,['run_job()'])
  assert.ok(miss.numbers.includes('v0.6.1'))
  assert.ok(miss.numbers.includes('502'))
})

test('extension manifest 正确声明 MV3 匹配域名与 web_accessible_resources',()=>{
  const extManifest=JSON.parse(readFileSync(new URL('./extension/manifest.json',import.meta.url),'utf8'))
  assert.equal(extManifest.manifest_version,3)
  assert.equal(extManifest.version,'0.9.0')
  const contentMatches=extManifest.content_scripts[0].matches
  const war=extManifest.web_accessible_resources[0]
  assert.ok(war.resources.includes('adapters.mjs'))
  assert.deepEqual(war.matches,contentMatches)
  for(const host of ['chatgpt.com','grok.com','chat.deepseek.com','claude.ai','gemini.google.com','antigravity.google']){
    assert.ok(contentMatches.some(m=>m.includes(host)),`缺少 ${host} 匹配规则`)
  }
})
