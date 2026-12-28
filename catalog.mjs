// Build a route map from the same sources as the four sites. Never publish the map.
import { readFileSync, readdirSync, mkdirSync, writeFileSync } from 'node:fs'
import { articleFields } from '../review-bussei/.vitepress/fields.mjs'
import { readCatalog } from '../notes-bussei/.vitepress/theme/catalog.mjs'
import { tools } from '../tools-bussei/.vitepress/theme/tools/menu.mjs'

const pages = []
function add(site, path, title, field) {
  if (!title || !field || !/^\/[\w./-]+$/.test(path)) throw Error(site + path)
  pages.push({site, path, title: title.trim(), field})
}
const base = site => '../' + site + '-bussei/src/'
for (const dir of ['topic','focus']) {
  for (const file of readdirSync(base('review') + dir,{recursive:true})) {
    if (!file.endsWith('.md')) continue
    const path = dir + '/' + file.replaceAll('\\','/').slice(0,-3)
    const md = readFileSync(base('review') + path + '.md','utf8')
    const title = md.match(/^#\s+(.+)$/m)?.[1]
    if (title) add('review','/'+path,title,articleFields(path,md)[0].name)
  }
}
for (const {link,text,field} of readCatalog(base('notes')+'index.md').articles.values()) add('notes',link,text,field)
for (const {link,text,category} of tools) add('tools',link,text,category)
for (const file of readdirSync(base('ai'))) {
  if (!file.endsWith('.md') || /^(index|about|privacy)\.md$/.test(file)) continue
  const title = readFileSync(base('ai')+file,'utf8').match(/^title:\s*(.+)$/m)?.[1]
  add('ai','/'+file.slice(0,-3),title,'Data & AI')
}
if (new Set(pages.map(p=>p.site+p.path)).size!==pages.length) throw Error('duplicate route')
for (const site of ['review','notes','tools','ai']) {
  const count = pages.filter(p=>p.site===site).length
  console.log(site,count)
  if (!count) throw Error('empty catalog')
}
mkdirSync('private',{recursive:true})
writeFileSync('private/catalog.json',JSON.stringify(pages))
