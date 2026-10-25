const { ok, eq, summary, page, load, PNG, readZip, wellFormedXml } = require('./helper');
/* ChatGPT: read the whole conversation from chatgpt.com's data (mocked server), options, dates, and the on-page UI. */
const CONV='6ad0f884-d4a4-83ec-9f44-7b5c44ee5460';
page(`https://chatgpt.com/c/${CONV}`);
const png=PNG;
const T1=Date.UTC(2026,9,10,12)/1000, T2=Date.UTC(2026,9,20,12)/1000;
const msg=(id,role,content,extra={})=>({id,message:{id,author:{role,...(extra.name?{name:extra.name}:{})},recipient:extra.recipient||'all',content,metadata:extra.metadata||{},create_time:/^(u2|t2|a2)$/.test(id)?T2:T1},parent:extra.parent,children:[]});
const N={};
const add=(n,parent)=>{ n.parent=parent; N[n.id]=n; };
N.root={id:'root',message:null,parent:null,children:[]};
add(msg('sys','system',{content_type:'text',parts:['']},{metadata:{is_visually_hidden_from_conversation:true}}),'root');
add(msg('u1','user',{content_type:'multimodal_text',parts:[{content_type:'image_asset_pointer',asset_pointer:'file-service://file-IMG1'},'Convert 172.180.120.10 in binary']},{metadata:{attachments:[{id:'file-IMG1',name:'q1.png',mime_type:'image/png'},{id:'file-PASTE',name:'Pasted text.txt',mime_type:'text/plain'}]}}),'sys');
add(msg('a_t','assistant',{content_type:'thoughts',thoughts:[]}),'u1');
add(msg('a_n','assistant',{content_type:'text',parts:['Let me compute that for you.']}),'a_t');
add(msg('a_c','assistant',{content_type:'code',text:'print(1)'},{recipient:'python'}),'a_n');
add(msg('t1','tool',{content_type:'execution_output',text:'1'},{name:'python'}),'a_c');
add(msg('a1','assistant',{content_type:'text',parts:['**172.180.120.10** in binary form:\n\n- 172 = 10101100\n- 180 = 10110100\n\nAnswer: `10101100.10110100`\ue200cite\ue202turn0search0\ue201 and 【4†source】. Download [result.csv](sandbox:/mnt/data/result.csv)\n\n| Key type | Who manages it? |\n|---|---|\n| **Customer-managed** | Customer |\n\n<box gap={4}> <row align=start gap={3}> <AsyncImage query="dark navy key" aspectRatio="4:3" width="124px"/> <box flex="1" gap={1}> Image 1 — Title slide <text color="secondary" size="sm">Use this as the opening slide.</text> Open the full image </box> </row> <divider color="subtle"/> </box>\n\n<WritingBlock id="58314" variant="document">D. Explainable Temporal Reasoning\nText here.</WritingBlock>']}),'t1');
add(msg('u2','user',{content_type:'text',parts:['Which protocol?\nline two']},{metadata:{attachments:[{id:'file-PDF1',name:'notes.pdf',mime_type:'application/pdf'},{id:'file-GONE',name:'secret.docx',mime_type:'application/vnd.openxmlformats-officedocument.wordprocessingml.document'}]}}),'a1');
add(msg('t2','tool',{content_type:'multimodal_text',parts:[{content_type:'image_asset_pointer',asset_pointer:'sediment://file_GEN1'}]},{name:'dalle'}),'u2');
add(msg('a2','assistant',{content_type:'text',parts:['Correct answer: Option 4 — TCP & UDP. Get [the deck](sandbox:/mnt/data/aws_kms_student_presentation.pptx)']},{metadata:{attachments:[{id:'file-PNG1',name:'userYfPZ9vvX0EDyD6rdgMsY4xV0_3ae2fcf090894a6b8e45467bc3945456_mnt_data_aws_kms_montage.png',mime_type:'image/png'},{id:'file-PNG2',name:'a_wide_dark_futuristic_digital_illustration_co.png',mime_type:''},{id:'file-PPTX',name:'aws_kms_student_presentation.pptx',mime_type:'application/vnd.openxmlformats-officedocument.presentationml.presentation'}]}}),'t2');
const conversation={title:'Convert IP to Binary',mapping:N,current_node:'a2'};
const calls=[]; const seenAuth=[]; let sandboxPptxCalls=0;
const respond=(url,headers)=>{ const u=new URL(url); const p=u.pathname+u.search; calls.push(p); if(u.pathname.startsWith('/backend-api')) seenAuth.push(headers&&headers.Authorization);
  const J=(o)=>({ok:true,buf:new TextEncoder().encode(JSON.stringify(o)).buffer,mime:'application/json'});
  if(u.pathname==='/api/auth/session') return J({accessToken:'tok123'});
  if(u.pathname===`/backend-api/conversation/${CONV}`) return J(conversation);
  if(/files\/download\/file-IMG1/.test(p)) return J({download_url:'https://files.oaiusercontent.com/img1'});
  if(/files\/download\/file-PDF1/.test(p)) return {ok:false,status:404};
  if(/files\/file-PDF1\/download/.test(p)) return J({download_url:'https://files.oaiusercontent.com/pdf1'});
  if(/file_GEN1/.test(p)) return J({download_url:'https://files.oaiusercontent.com/gen1'});
  if(/files\/download\/file-PNG1/.test(p)) return J({download_url:'https://files.oaiusercontent.com/png1'});
  if(/files\/download\/file-PNG2/.test(p)) return J({download_url:'https://files.oaiusercontent.com/png2'});
  if(/files\/download\/file-PPTX/.test(p)) return J({download_url:'https://files.oaiusercontent.com/pptx1'});
  if(/files\/download\/file-PASTE/.test(p)) return J({download_url:'https://files.oaiusercontent.com/paste1'});
  if(/interpreter\/download/.test(p)&&/pptx/.test(decodeURIComponent(p))) { sandboxPptxCalls++; return J({download_url:'https://files.oaiusercontent.com/pptx1'}); }
  if(/interpreter\/download/.test(p)&&/result\.csv/.test(decodeURIComponent(p))&&/message_id=a1/.test(p)) return J({download_url:'https://files.oaiusercontent.com/csv1'});
  if(u.host==='files.oaiusercontent.com'){ if(/png1|png2/.test(u.pathname)) return {ok:true,buf:new Uint8Array(png).buffer,mime:'image/png'}; if(/pptx1/.test(u.pathname)) return {ok:true,buf:new Uint8Array([80,75,3,4]).buffer,mime:'application/octet-stream'}; if(/paste1/.test(u.pathname)) return {ok:true,buf:new TextEncoder().encode('You are a senior reviewer.\nLine two of the long paste.').buffer,mime:'text/plain'}; if(/img1|gen1/.test(u.pathname)) return {ok:true,buf:new Uint8Array(png).buffer,mime:'image/png'}; if(/pdf1/.test(u.pathname)) return {ok:true,buf:new Uint8Array([37,80,68,70,45]).buffer,mime:'application/pdf'}; if(/csv1/.test(u.pathname)) return {ok:true,buf:new TextEncoder().encode('a,b\n1,2').buffer,mime:'text/csv'}; }
  return {ok:false,status:404}; };
global.fetch=async(url,init={})=>{ const r=respond(String(url),init.headers); return r.ok?{ok:true,status:200,headers:{get:(k)=>/content-type/i.test(k)?r.mime:''},arrayBuffer:async()=>r.buf}:{ok:false,status:r.status||500,headers:{get:()=>''},arrayBuffer:async()=>new ArrayBuffer(0)}; };
global.browser={runtime:{sendMessage:async(m)=>respond(m.url,m.headers)},storage:{local:{get:async()=>({}),set:async()=>{}}}};
load(['extractors','render','shared','claude_api','chatgpt_api','content']);
const CE=window.__CE;
(async()=>{
  const O={...CE.defaultOptions};
  let ir=await CE.chatgptCollect(()=>{},O); CE.applyOptions(ir,O);
  ok(ir.messages.length===4,'4 visible messages (system + thoughts + tool output hidden)');
  ok(ir.messages[0].attachments.length===1 && ir.assets[ir.messages[0].attachments[0]].status==='ok','uploaded image downloaded once (pointer + attachment deduped)');
  ok(ir.messages[0].blocks[0].type==='pasted' && /senior reviewer/.test(ir.messages[0].blocks[0].text) && !ir.assets.some(a=>/Pasted text/i.test(a.name)),'"Pasted text.txt" shown inline as Pasted:, first, with no file asset');
  const a1=ir.messages[1]; const txt=JSON.stringify(a1.blocks);
  ok(!/ue200|turn0search|【/.test(txt) && txt.includes('Let me compute') && txt.includes('Ran 1 tool call'),'citation junk removed, narration + tool note present by default');
  ok(a1.attachments.length===1 && ir.assets[a1.attachments[0]].name==='result.csv' && ir.assets[a1.attachments[0]].status==='ok','file made by code downloaded via sandbox link');
  ok(!txt.includes('sandbox:'),'sandbox URL replaced by plain file name');
  const u2=ir.messages[2].attachments.map(i=>ir.assets[i]); ok(u2[0].status==='ok'&&u2[1].status==='missing'&&/404/.test(u2[1].reason),'PDF found via 2nd endpoint; unavailable docx has a reason: '+u2[1].reason);
  ok(ir.messages[3].blocks.some(b=>b.type==='img'),'generated image placed in the answer');
  ok(seenAuth.length>3 && seenAuth.every(a=>a==='Bearer tok123'),'every /backend-api call carried the bearer token');
  // options
  ir=await CE.chatgptCollect(()=>{},{...O,finalOnly:true,hideTools:true}); const t2=JSON.stringify(ir.messages[1].blocks);
  ok(!t2.includes('Let me compute')&&!t2.includes('Ran 1 tool')&&t2.includes('binary form'),'options: final answer only + tool line hidden');
  ir=await CE.chatgptCollect(()=>{},{...O,range:'last',rangeN:2}); CE.applyOptions(ir,{...O,range:'last',rangeN:2});
  ok(ir.messages.length===2 && ir.messages[0].role==='user' && ir.meta.notes.length===1,'options: last 2 messages + note: '+ir.meta.notes[0]);
  ir=await CE.chatgptCollect(()=>{},{...O,range:'from',rangeN:3}); ok(ir.messages.length===2 && ir.assets.every(a=>a.name!=='q1.png'),'options: from message 3 -> earlier assets never downloaded');
  const r=CE.mdToBlocks('x'); const irp={meta:{notes:[]},source:'api',messages:[{role:'user',attachments:[],blocks:[{type:'pasted',text:'l1\nl2\nl3\nl4\nl5'}]}],assets:[]}; CE.applyOptions(irp,{...O,pastedMax:2}); ok(irp.messages[0].blocks[0].text==='l1\nl2\n... (3 more lines omitted)','options: pasted text shortened');

  // ---- fixes for the issues seen in the real exports ----
  ir=await CE.chatgptCollect(()=>{},O); CE.applyOptions(ir,O);
  const allTxt=JSON.stringify(ir.messages.map(m=>m.blocks.filter(b=>b.type!=='img')));
  ok(!/<box|<row|AsyncImage|<divider|<text |WritingBlock|<\/box>/.test(allTxt),'ChatGPT interface tags removed from the text');
  ok(/Use this as the opening slide\./.test(allTxt) && /Image 1/.test(allTxt) && /D\. Explainable Temporal Reasoning/.test(allTxt),'...but the words inside them are kept');
  const tbl=ir.messages[1].blocks.find(b=>b.type==='table'); ok(tbl && tbl.rows[1][0]==='Customer-managed' && !/\*\*/.test(JSON.stringify(tbl)),'table cells have no ** markers: '+JSON.stringify(tbl&&tbl.rows[1]));
  const a2=ir.messages[3]; const imgs=a2.blocks.filter(b=>b.type==='img').map(b=>ir.assets[b.asset]);
  ok(imgs.length>=3 && imgs.every(a=>a.kind==='image'&&a.status==='ok'),'generated pictures sent as attachments are embedded as images ('+imgs.map(a=>a.name).join(', ')+')');
  ok(imgs.some(a=>a.name==='aws_kms_montage.png') && !ir.assets.some(a=>/user[A-Za-z0-9]{20,}_/.test(a.name)),'long "user…_mnt_data_" prefixes removed from file names');
  const pptx=ir.assets.filter(a=>/\.pptx$/.test(a.name)); ok(pptx.length===1 && pptx[0].status==='ok' && a2.attachments.length===1 && sandboxPptxCalls===0,'a file that is both an attachment and a sandbox link is saved once (no duplicate download)');
  // ---- date range ----
  const D=(o)=>CE.chatgptCollect(()=>{},{...O,...o});
  let dr=await D({dateFrom:'2026-10-15'}); ok(dr.messages.length===2 && dr.messages[0].role==='user' && /Date range 2026-10-15 to today: 2 of 4/.test(dr.meta.notes[0]) && dr.dateApplied,'date range FROM 15 Oct keeps the later chat only: '+dr.meta.notes[0]);
  ok(!dr.assets.some(a=>a.name==='q1.png'),'  ...and does not download files from excluded days');
  dr=await D({dateTo:'2026-10-12'}); ok(dr.messages.length===2 && dr.messages[0].blocks.some(b=>b.type==='pasted'),'date range TO 12 Oct keeps the earlier chat only');
  dr=await D({dateFrom:'2026-10-10',dateTo:'2026-10-20'}); ok(dr.messages.length===4,'both dates inclusive: 10 Oct to 20 Oct keeps everything');
  dr=await D({dateFrom:'2026-10-20',dateTo:'2026-10-20'}); ok(dr.messages.length===2,'single day (20 Oct to 20 Oct) works');
  let err=null; try{ await D({dateFrom:'2026-11-01'}); }catch(e){err=e;} ok(err&&err.noFallback&&/No messages were sent between 2026-11-01 and today/.test(err.message),'empty range -> clear error that skips the page-scan fallback: '+(err&&err.message));
  dr=await D({dateFrom:'2026-10-15',range:'last',rangeN:1}); ok(dr.messages.length===1,'date range combines with "last N messages"');
  const noDates={meta:{notes:[]},messages:[],assets:[],source:'dom'}; CE.applyOptions(noDates,{...O,dateFrom:'2026-10-01'}); ok(/Date range not applied/.test(noDates.meta.notes[0]),'page-scan data (no dates) says the range could not be applied');
  // render all formats
  ir=await CE.chatgptCollect(()=>{},O); CE.applyOptions(ir,O);
  for (const a of ir.assets){ if(a.kind==='image'&&a.blob) a.dataUrl='data:image/png;base64,'+png.toString('base64'); if(a.blob&&/\.csv$/.test(a.name)) a.text=await a.blob.text(); }
  const R=CE.render; R.imageToPng=async()=>({bytes:new Uint8Array(png),w:200,h:100});
  const gz=readZip(Buffer.from(await (await R.toZip(ir)).arrayBuffer())); const gd=readZip(Buffer.from(await (await R.toDocx(ir)).arrayBuffer()));
  ok(gz.valid&&gd.valid&&wellFormedXml(gd.entries.get('word/document.xml').toString('utf8')),'rendered ZIP and Word files for this chat are valid');
  ok(gz.entries.has('files/aws_kms_montage.png')&&gz.entries.has('files/aws_kms_student_presentation.pptx')&&!gz.entries.has('files/Pasted text.txt'),'ZIP contains the generated image and pptx, and no file for the pasted text');
  ok(/Pasted:/.test(R.toHTML(ir))&&!/AsyncImage|<box/.test(R.toHTML(ir)),'HTML for the PDF shows Pasted: and no leftover interface tags');

  // ---------- UI: click through options panel and the summary screen ----------
  URL.createObjectURL=()=>'blob:x'; URL.revokeObjectURL=()=>{}; window.URL.createObjectURL=URL.createObjectURL;
  let stored=null; browser.storage.local.set=async(o)=>{stored=o;}; browser.storage.local.get=async()=>(stored||{});
  const hostEl=[...document.documentElement.children].find(e=>e.shadowRoot); const sr=hostEl.shadowRoot; const q=(sel)=>sr.querySelector(sel);
  const tick=(ms=60)=>new Promise(r=>setTimeout(r,ms));
  q('[data-fmt="options"]').click(); await tick();
  const checks=[...q('.modal').querySelectorAll('input[type=checkbox]')]; checks[0].checked=true; checks[1].checked=true;
  const nums=q('.modal').querySelectorAll('input[type=number]'); nums[0].value='40'; const sels=q('.modal').querySelectorAll('select'); const themeSel=sels[0]; themeSel.value='light'; const sel=sels[1]; sel.value='last'; sel.dispatchEvent(new window.Event('change')); nums[1].value='3';
  const dates=q('.modal').querySelectorAll('input[type=date]'); dates[0].value='2026-10-20'; dates[1].value='2026-10-10';
  [...q('.modal').querySelectorAll('button')].find(b=>b.textContent==='Save').click(); await tick();
  ok(stored===null && /later than/.test(q('.modal').textContent),'options panel refuses From later than To: '+q('.modal .bad').textContent);
  dates[0].value='2026-10-10'; dates[1].value='2026-10-20';
  [...q('.modal').querySelectorAll('button')].find(b=>b.textContent==='Save').click(); await tick();
  ok(stored&&stored.opts.dateFrom==='2026-10-10'&&stored.opts.dateTo==='2026-10-20','options panel saves the date range');
  ok(stored&&stored.opts.theme==='light' && hostEl.style.getPropertyValue('--cs')==='light','theme choice saved and applied immediately: '+(stored&&stored.opts.theme));
  ok(stored&&stored.opts.hideTools&&stored.opts.finalOnly&&stored.opts.pastedMax===40&&stored.opts.range==='last'&&stored.opts.rangeN===3,'options panel saves choices: '+JSON.stringify(stored&&stored.opts));
  stored={opts:{...CE.defaultOptions,showSummary:true}};
  q('[data-fmt="md"]').click(); await tick(400);
  const sumText=q('.modal').textContent;
  ok(/Export finished/.test(sumText)&&/4 messages \(2 yours, 2 from ChatGPT\)/.test(sumText),'summary shows counts: '+sumText.slice(0,110).replace(/\n/g,' '));
  ok(/secret\.docx/.test(sumText)&&/ChatGPT refused the download \(HTTP 404\)/.test(sumText)&&/Add this file yourself/.test(sumText),'summary lists the file to add yourself, with a readable reason');
  ok(q('.scrim').classList.contains('show'),'summary window is visible');
  [...q('.modal').querySelectorAll('button')].find(b=>b.textContent==='Close').click(); await tick();
  stored={opts:{...CE.defaultOptions,showSummary:false}}; q('[data-fmt="md"]').click(); await tick(400);
  ok(!q('.scrim').classList.contains('show'),'summary can be switched off in options');
  ok(/^API: ok/.test(await CE.apiProbe()),'debug probe reports the data shape');
  summary();
})().catch(e=>{console.log('FAIL  crashed: '+e.stack);process.exitCode=1;});
