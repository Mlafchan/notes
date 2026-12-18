import {Editor} from '@tiptap/core'
import StarterKit from '@tiptap/starter-kit'
import {createElement,NotebookPen,PanelLeft,Plus,Search,ArrowDownWideNarrow,ArrowUpWideNarrow,
 Pin,Trash2,Check,Undo2,Redo2,Bold,Italic,Strikethrough,Heading1,Heading2,List,ListOrdered,
 Quote,Code,SquareCode,Underline,CalendarDays} from 'lucide'

const $=s=>document.querySelector(s)
function icon(shape,size=18){
  const node=createElement(shape)
  node.setAttribute('width',size)
  node.setAttribute('height',size)
  node.setAttribute('stroke-width',1.8)
  return node
}
for(const [select,shape] of [['.logo',NotebookPen],['#open',PanelLeft],['#close',PanelLeft],
 ['#search',Search],['#add',Plus],['#pin',Pin],['#remove',Trash2],['#sort',ArrowDownWideNarrow]])
  $(select).prepend(icon(shape,select==='.logo'?28:18))

let notes=[],current,ascending=false,dirty=false,saving=false,timer,busy=false
const mobile=matchMedia('(max-width: 760px)')
function sidebar(show){document.body.classList.toggle('collapsed',!show)}
sidebar(!mobile.matches)
mobile.onchange=()=>sidebar(!mobile.matches)
$('#open').onclick=()=>sidebar(true)
$('#close').onclick=()=>sidebar(false)

async function api(path='',method='GET',data){
  const res=await fetch('/notes'+path,{method,headers:{'Content-Type':'application/json'},
    body:JSON.stringify(data),keepalive:!!data && JSON.stringify(data).length<12000})
  if(!res.ok) throw Error(res.status)
  return res.json()
}
function message(label,ok=false){
  $('#status').textContent=label
  if(ok) $('#status').prepend(icon(Check,16))
  $('#status').classList.toggle('error',label.includes('Ошибка'))
}
const editor=new Editor({
  element:$('#editor'), extensions:[StarterKit.configure({link:false})],
  onUpdate(){current.body=editor.getJSON(); changed()},
  onTransaction(){for(const b of $('#tools').children) b.classList.toggle('active',b.isActive?.()||false)}
})
function tool(label,shape,action,type,attrs,group=false){
  const b=document.createElement('button')
  b.title=label
  b.setAttribute('aria-label',label)
  b.append(icon(shape))
  if(group)b.className='group'
  b.onmousedown=e=>e.preventDefault()
  b.onclick=()=>editor.chain().focus()[action](attrs).run()
  if(type)b.isActive=()=>editor.isActive(type,attrs)
  $('#tools').append(b)
}
tool('Отменить',Undo2,'undo')
tool('Повторить',Redo2,'redo')
tool('Заголовок',Heading1,'toggleHeading','heading',{level:1},true)
tool('Подзаголовок',Heading2,'toggleHeading','heading',{level:2})
tool('Жирный',Bold,'toggleBold','bold',undefined,true)
tool('Курсив',Italic,'toggleItalic','italic')
tool('Подчёркнутый',Underline,'toggleUnderline','underline')
tool('Зачёркнутый',Strikethrough,'toggleStrike','strike')
tool('Список',List,'toggleBulletList','bulletList',undefined,true)
tool('Нумерация',ListOrdered,'toggleOrderedList','orderedList')
tool('Цитата',Quote,'toggleBlockquote','blockquote')
tool('Код',Code,'toggleCode','code')
tool('Блок кода',SquareCode,'toggleCodeBlock','codeBlock')

const plain=node=>node.text??node.content?.map(plain).join(' ')??''
const date=(n,long=false)=>new Date(n.updated_at).toLocaleDateString('ru-RU',
  long?{day:'numeric',month:'long',year:'numeric'}:{day:'numeric',month:'short'})
function renderList(){
  const q=$('#query').value.toLowerCase().trim()
  const items=notes.filter(n=>(n.title+' '+plain(n.body)).toLowerCase().includes(q))
  items.sort((a,b)=>Number(b.pinned)-Number(a.pinned)||
    (ascending?1:-1)*(Date.parse(a.updated_at)-Date.parse(b.updated_at)||a.id-b.id))
  $('#count').textContent=items.length
  $('nav').replaceChildren()
  if(!items.length) $('nav').textContent=q?'Ничего не найдено':'Список пуст'
  for(const n of items){
    const b=document.createElement('button')
    b.className=n===current?'chosen':''
    b.innerHTML='<strong></strong><span></span><time></time>'
    b.children[0].textContent=n.title.trim()||'Без названия'
    b.children[1].textContent=plain(n.body)||'Пустая заметка'
    b.children[2].textContent=date(n)
    if(n.pinned)b.append(icon(Pin,15))
    b.onclick=()=>transition(()=>select(n))
    $('nav').append(b)
  }
}
function info(){
  if(!current)return
  $('small').replaceChildren(icon(CalendarDays,15),date(current,true))
  $('#pin').classList.toggle('active',current.pinned)
  $('#pin').title=current.pinned?'Открепить':'Закрепить'
  const text=editor.getText().trim()
  $('footer').textContent='Слов: '+(text?text.split(/\s+/).length:0)+'   ·   Символов: '+text.length
}
function select(n){
  current=n
  $('section').hidden=!n
  $('#empty').hidden=!!n
  $('#pin').hidden=$('#remove').hidden=!n
  if(n){
    // Отдельная история отмены для каждой открываемой заметки.
    editor.commands.setContent(n.body,{emitUpdate:false})
    editor.view.updateState(editor.state.constructor.create({
      doc:editor.state.doc,plugins:editor.state.plugins,schema:editor.schema}))
    $('#title').value=n.title
    info()
  }
  if(mobile.matches)sidebar(false)
  renderList()
  message(n?'Сохранено':'Мои заметки',!!n)
}
function changed(){
  dirty=true
  message('Есть изменения')
  info()
  renderList()
  clearTimeout(timer)
  timer=setTimeout(save,400)
}
//Если во время записи были правки, отправляем новую версию.
async function save(){
  if(saving)return saving
  saving=(async()=>{
    while(dirty){
      dirty=false
      message('Сохранение…')
      try{
        const result=await api('/'+current.id,'PUT',current)
        current.updated_at=result.updated_at
        renderList()
        info()
      }catch{
        dirty=true
        message('Ошибка записи · Повторить')
        return false
      }
    }
    message('Сохранено',true)
    return true
  })()
  try{return await saving}finally{saving=false}
}
async function transition(action){
  if(busy)return
  busy=true
  $('section').inert=true
  $('#pin').disabled=true
  try{if(await save())await action()}
  catch{message('Ошибка операции · Повторите действие')}
  finally{busy=false;$('section').inert=false;$('#pin').disabled=false}
}
$('#title').oninput=e=>{current.title=e.target.value;changed()}
$('#pin').onclick=()=>{if(current){current.pinned=!current.pinned;changed()}}
$('#status').onclick=()=>{if(dirty)save();else if($('#add').disabled)location.reload()}
$('#query').oninput=renderList
$('#sort').onclick=e=>{
  ascending=!ascending
  e.currentTarget.title=ascending?'Сначала новые':'Сначала старые'
  e.currentTarget.replaceChildren(icon(ascending?ArrowUpWideNarrow:ArrowDownWideNarrow))
  renderList()
}
$('#add').onclick=$('#empty button').onclick=()=>transition(async()=>{
  const n=await api('','POST',{title:'',body:{type:'doc',content:[{type:'paragraph'}]},pinned:false})
  notes.unshift(n)
  $('#query').value=''
  select(n)
  requestAnimationFrame(()=>$('#title').focus())
})
$('#remove').onclick=()=>{if(current)$('dialog').showModal()}
$('dialog').onclose=()=>{
  const yes=$('dialog').returnValue==='yes'
  $('dialog').returnValue=''
  if(yes)transition(async()=>{
    await api('/'+current.id,'DELETE')
    notes=notes.filter(n=>n!==current)
    select(notes[0])
  })
}
window.onbeforeunload=e=>{if(dirty||saving){e.preventDefault();e.returnValue=true}}
document.onvisibilitychange=()=>{if(document.hidden&&dirty)save()}
document.onkeydown=e=>{
  if((e.ctrlKey||e.metaKey)&&e.code==='KeyS'){e.preventDefault();if(current)save()}
  if(e.target===$('#title')&&e.key==='Enter')editor.commands.focus('start')
}
api().then(data=>{notes=data;select(notes.find(n=>n.pinned)||notes[0]);$('#add').disabled=false})
.catch(()=>message('Ошибка загрузки · Повторить'))
