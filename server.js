'use strict';
const http=require('node:http'), fs=require('node:fs');
const {randomBytes}=require('node:crypto');
const {Store,check}=require('./store');
function portal(db) {
  const sessions=new Map();
  return http.createServer(async(req,res)=>{
    const send=(value,status=200,type='application/json')=>{
      res.writeHead(status,{'Content-Type':type+'; charset=utf-8',
        'Cache-Control':'no-store','X-Content-Type-Options':'nosniff',
        'Content-Security-Policy':"default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'"});
      res.end(typeof value==='string'?value:JSON.stringify(value));
    };
    try {
      const host='127.0.0.1:'+req.socket.localPort;
      check(req.headers.host===host,'Неверный адрес',403);
      const url=new URL(req.url,'http://'+host), path=url.pathname;
      const get=k=>url.searchParams.get(k);
      const files={'/':['index.html','text/html'],'/ui.js':['ui.js','text/javascript'],
        '/map.js':['map.js','text/javascript'],
        '/moscow.json':['data/moscow.json','application/json']};
      if (Object.hasOwn(files,path)) {
        const [file,type]=files[path];
        return send(fs.readFileSync(__dirname+'/'+file,'utf8'),200,type);
      }
      const post=req.method==='POST';
      check(post || req.method==='GET','Метод не поддерживается',405);
      let body={};
      if(post) {
        check((!req.headers.origin || req.headers.origin==='http://'+host) &&
          req.headers['content-type']==='application/json','Неверный запрос',403);
        let size=0, parts=[];
        for await(const part of req) {
          size+=part.length;
          check(size<=4194304,'Запрос больше 4 МиБ',413);
          parts.push(part);
        }
        try { body=JSON.parse(Buffer.concat(parts)); }
        catch { check(false,'Ошибка JSON'); }
        check(body && typeof body==='object','Нужен объект');
      }
      const sid=(req.headers.cookie||'').match(/(?:^|; *)sid=([a-f0-9]+)/)?.[1];
      const session=sessions.get(sid);
      if (session?.until<=Date.now()) sessions.delete(sid);
      const user=sessions.get(sid)?.name;
      const role=user?db.one('SELECT role FROM users WHERE login=?',user).role:'visitor';
      const actor=user||'Посетитель';
      const allow=(...roles)=>{
        if (!roles.includes(role)) {
          db.log(actor,'Отказ',path);
          check(false,'Недостаточно прав',403);
        }
      };
      const layer=post?body.layer:Number(get('layer'));
      if (post && path==='/login') {
        check(typeof body.name==='string','Укажите логин');
        db.login(body.name,body.password);
        const key=randomBytes(24).toString('hex');
        sessions.delete(sid);
        sessions.set(key,{name:body.name,until:Date.now()+3600000});
        res.setHeader('Set-Cookie','sid='+key+'; Path=/; HttpOnly; SameSite=Strict');
      } else if (post && path==='/logout') {
        sessions.delete(sid);
        res.setHeader('Set-Cookie','sid=; Max-Age=0; Path=/; HttpOnly; SameSite=Strict');
      } else if (path==='/catalog' && !post) {
        const op=role==='operator';
        return send({user,role,layers:db.all('SELECT * FROM layers'+
          (op?'':' WHERE current IS NOT NULL')+' ORDER BY id')});
      } else if (!post && ['/features','/export'].includes(path)) {
        if (path==='/export') allow('analyst');
        const result=db.search(layer,get('q')||'',get('bbox'));
        if (path==='/export') {
          check(result.features.length,'Пустая выборка',404);
          check(result.version===Number(get('v')),'Версия изменилась. Обновите карту',409);
          res.setHeader('Content-Disposition','attachment; filename="layer-'+
            layer+'-v'+result.version+'.geojson"');
          db.log(actor,'Экспорт',layer+' / v'+result.version+' / '+result.features.length);
        }
        return send(result,200,'application/geo+json');
      } else if (post && path==='/import') {
        allow('operator');
        check(Number.isInteger(layer) && db.one('SELECT id FROM layers WHERE id=?',layer),
          'Неизвестный слой');
        return send(db.load(user,layer,body.data));
      } else if (post && path==='/publish') {
        allow('operator');
        db.publish(user,layer,body.version);
      } else if (!post && path==='/jobs') {
        allow('operator');
        return send(db.all('SELECT j.id,j.status,j.total,j.stamp,v.id version '+
          'FROM jobs j LEFT JOIN versions v ON v.job=j.id '+
          'WHERE j.layer=? ORDER BY j.id DESC',layer));
      } else if (!post && path==='/report') {
        allow('operator');
        const job=db.one('SELECT * FROM jobs WHERE id=?',Number(get('id')));
        check(job,'Задание не найдено',404);
        return send({...job,issues:JSON.parse(job.issues)});
      } else if (!post && path==='/admin') {
        allow('admin');
        return send({users:db.all('SELECT login,role FROM users'),
          log:db.all('SELECT * FROM audit WHERE stamp>=? AND stamp<=? '+
            'AND instr(action,?)>0 ORDER BY id DESC LIMIT 200',
            get('from')||'',(get('to')||'9999')+' 23:59:59',get('action')||'')});
      } else if (post && path==='/role') {
        allow('admin');
        check(['operator','analyst','visitor'].includes(body.role),'Неверная роль');
        db.tx(()=>{
          const prev=db.one("SELECT role FROM users WHERE login='guest'").role;
          db.run("UPDATE users SET role=? WHERE login='guest'",body.role);
          db.log(actor,'Права','guest: '+prev+' → '+body.role);
        });
      } else check(false,'Маршрут не найден',404);
      send({ok:true});
    } catch (e) {
      if (!e.status) console.error(e);
      send({error:e.status?e.message:'Внутренняя ошибка'},e.status||500);
    }
  });
}
module.exports=portal;
if (require.main===module) {
  const db=new Store(__dirname+'/moscow.sqlite');
  db.init();
  const server=portal(db);
  server.listen(0,'127.0.0.1',()=>{
    const url='http://127.0.0.1:'+server.address().port;
    console.log(url,'\nCtrl+C — остановить сервер');
    if(process.argv.includes('--open') && process.platform==='win32')
      require('node:child_process').spawn('explorer.exe',[url]);
  });
}
