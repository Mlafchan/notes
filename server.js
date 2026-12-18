import {createServer} from 'node:http'
import {readFile} from 'node:fs/promises'
import {PGlite} from '@electric-sql/pglite'
import pg from 'pg'
import {examples} from './examples.js'

const port = Number(process.env.PORT || 3000)
const db = process.env.DATABASE_URL
  ? new pg.Pool({connectionString: process.env.DATABASE_URL})
  : new PGlite('./data')
const first = !(await db.query("SELECT to_regclass('notes') AS name")).rows[0].name
await db.query(await readFile('init.sql','utf8'))
const insert = 'INSERT INTO notes(title,body,pinned) VALUES ($1,$2,$3) RETURNING *'
if (first) {
  for (const [title, body, pinned] of examples) {
    await db.query(insert,[title,JSON.stringify(body),pinned])
  }
}

const assets = {'/':'text/html','/style.css':'text/css','/app.js':'text/javascript'}
createServer(async (req,res)=>{
  const reply=(status,data)=>{
    res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'})
    res.end(JSON.stringify(data))
  }
  try {
    const {url,method,headers}=req
    if(!['localhost','127.0.0.1'].includes(headers.host?.split(':')[0]) ||
      (headers.origin && headers.origin!=='http://'+headers.host)) return reply(403,null)
    if(method==='GET' && Object.hasOwn(assets,url)){
      const file=await readFile('public'+(url==='/'?'/index.html':url))
      res.writeHead(200,{'Content-Type':assets[url]+'; charset=utf-8'})
      return res.end(file)
    }
    if(url==='/notes' && method==='GET')
      return reply(200,(await db.query('SELECT * FROM notes ORDER BY updated_at DESC,id DESC')).rows)
    const id=url.match(/^\/notes\/([1-9]\d*)$/)?.[1]
    if(id && method==='DELETE'){
      const {rows}=await db.query('DELETE FROM notes WHERE id=$1 RETURNING id',[id])
      return reply(rows.length?200:404,rows[0]??null)
    }
    if((id && method==='PUT') || (url==='/notes' && method==='POST')){
      const chunks=[]
      let size=0
      for await (const chunk of req){
        if((size+=chunk.length)>2000000) return reply(413,null)
        chunks.push(chunk)
      }
      const note=JSON.parse(Buffer.concat(chunks).toString())
      if(typeof note?.title!=='string'||note.title.length>120||note.body?.type!=='doc'||
         typeof note.pinned!=='boolean') return reply(400,null)
      const args=[note.title,JSON.stringify(note.body),note.pinned]
      const {rows}=id?await db.query(
        'UPDATE notes SET title=$1,body=$2,pinned=$3,updated_at=now() WHERE id=$4 RETURNING *',
        [...args,id]):await db.query(insert,args)
      return reply(rows.length?(id?200:201):404,rows[0]??null)
    }
    reply(404,null)
  } catch(e){
    console.error(e.message)
    reply(e instanceof SyntaxError?400:500,null)
  }
}).listen(port,'127.0.0.1',()=>console.log('http://127.0.0.1:'+port))
