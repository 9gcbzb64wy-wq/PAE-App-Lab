'use strict'
const $ = id => document.getElementById(id)
const tell = message => $('status').textContent = message
let db, snapshot, editing, candidate, selection = 0
const exact = (o,keys) => o && Object.keys(o).sort().join('|') === keys &&
  Object.keys(o).length === keys.split('|').length && keys.split('|').every(k => Object.hasOwn(o,k))
function validate(data) {
  if (!exact(data,'schema|tasks') || ![1,2].includes(data.schema) ||
      !Array.isArray(data.tasks) || data.tasks.length > 500) throw Error()
  const ids = new Set()
  const tasks = data.tasks.map(t => {
    const legacy = data.schema === 1
    if (!exact(t,legacy ? 'id|title' : 'done|id|title') ||
        typeof t.id !== 'string' || !/^[a-zA-Z0-9-]{1,64}$/.test(t.id) || ids.has(t.id) ||
        typeof t.title !== 'string' || !t.title.trim() || t.title.length > 100 ||
        /[\x00-\x1f]/.test(t.title) || (!legacy && typeof t.done !== 'boolean')) throw Error()
    ids.add(t.id)
    return {...t,done:legacy ? false : t.done}
  })
  return {schema:2,tasks}
}
const dbName = location.pathname.startsWith('/PAE-App-Lab/') ? 'pae-lab-synthetic' : 'pae-lab'
const openDB = indexedDB.open(dbName,2)
openDB.onblocked = () => tell('請關閉其他分頁後重試')
openDB.onerror = () => tell('本機資料庫無法開啟，請檢查版本及儲存設定')
openDB.onupgradeneeded = event => {
  if (!event.oldVersion) openDB.result.createObjectStore('lists').put({schema:2,tasks:[]},'main')
  else {
    const store = openDB.transaction.objectStore('lists')
    const read = store.get('main')
    read.onsuccess = () => store.put(validate(read.result),'main')
  }
}
openDB.onsuccess = () => {
  db = openDB.result
  db.onversionchange = () => { db.close(); location.reload() }
  const read = db.transaction('lists').objectStore('lists').get('main')
  read.onsuccess = () => { snapshot = validate(read.result); render() }
  read.onerror = () => tell('讀取失敗')
}
function clearPreview() {
  selection++
  candidate = null
  $('file').value = $('preview').textContent = ''
  $('restore').hidden = true
}
function commit(tasks) {
  let next
  try { next = validate({schema:2,tasks}) }
  catch { return tell('請確認名稱有效且清單未超過 500 筆') }
  const previous = snapshot
  const tx = db.transaction('lists','readwrite')
  const store = tx.objectStore('lists')
  const read = store.get('main')
  read.onsuccess = () => {
    if (JSON.stringify(read.result) !== JSON.stringify(previous)) return tx.abort()
    store.put(next,'main')
  }
  tx.onabort = () => tell('未寫入，請重載並檢查空間或其他分頁變更')
  tx.oncomplete = () => {
    snapshot = next
    clearPreview()
    reset()
    render()
    tell('已儲存在本機')
  }
}
function reset() {
  editing = null
  $('title').value = ''
  $('cancel').hidden = true
  $('save').textContent = '新增'
}
$('cancel').onclick = reset
$('entry').onsubmit = e => {
  e.preventDefault()
  const title = $('title').value.trim()
  const tasks = snapshot.tasks.slice()
  if (editing) commit(tasks.map(t => t.id === editing ? {...t,title} : t))
  else commit([...tasks,{id:crypto.randomUUID(),title,done:false}])
}
function render() {
  $('save').disabled = false
  const tasks = snapshot.tasks
  const left = tasks.filter(t => !t.done)
  $('hint').textContent = !tasks.length ? '新增第一項練習任務' :
    !left.length ? '全部完成！' : '還有 '+left.length+' 項 · 先做「'+left[0].title+'」'
  const bar = document.querySelector('progress')
  bar.max = tasks.length || 1
  bar.value = tasks.length-left.length
  $('list').replaceChildren()
  for (const task of tasks) {
    const row = document.createElement('article')
    function action(label,fn,style='') {
      const b = document.createElement('button')
      b.textContent = label
      b.onclick = fn
      b.className = style
      row.append(b)
    }
    action(task.done?'復原':'完成',()=>commit(tasks.map(t=>t===task?{...t,done:!t.done}:t)))
    const name = document.createElement('strong')
    name.textContent = task.title
    if (task.done) name.className = 'done'
    row.append(name)
    action('修改',()=>{
      editing = task.id
      $('title').value = task.title
      $('title').focus()
      $('save').textContent = '儲存'
      $('cancel').hidden = false
    })
    action('刪除',()=>{if(confirm('刪除此任務？')) commit(tasks.filter(t=>t!==task))},'danger')
    $('list').append(row)
  }
}
$('download').onclick = () => {
  if (!snapshot) return
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([JSON.stringify(snapshot)],{type:'application/json'}))
  a.download = 'app-lab.json'
  a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),30000)
}
$('file').onchange = async e => {
  const file = e.target.files[0]
  clearPreview()
  const token = selection
  try {
    if (!snapshot || !file || file.size > 1048576) throw Error()
    const raw = new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer())
    if (token !== selection) return
    const data = JSON.parse(raw)
    const checked = validate(data)
    // JSON.parse keeps only the last duplicate. Count keys in the original text.
    const keys = raw.replace(/"(?:[^"\\]|\\.)*"/g,'').split(':').length - 1
    if (keys !== 2 + checked.tasks.length * (data.schema === 1 ? 2 : 3)) throw Error()
    candidate = checked
    $('preview').textContent = 'v'+data.schema+' → v2 · '+checked.tasks.length+' 筆，取代現有 '+snapshot.tasks.length+' 筆\n'+
      checked.tasks.map(t=>(t.done?'✓ ':'○ ')+t.title).join('\n')
    $('restore').hidden = false
    tell('預覽中，尚未寫入')
  } catch { if(token === selection) tell('拒絕還原，請檢查 JSON 格式、版本與大小') }
}
$('restore').onclick = () => { if(candidate) commit(candidate.tasks) }
navigator.serviceWorker.register('./sw.js',{scope:'./',updateViaCache:'none'}).then(()=>navigator.serviceWorker.ready)
  .then(()=>$('network').textContent='離線檔案已就緒')
  .catch(()=>$('network').textContent='離線功能無法使用')
