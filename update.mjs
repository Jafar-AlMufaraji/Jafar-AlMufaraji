import {execFileSync} from 'node:child_process';
import {writeFileSync, mkdirSync, readFileSync} from 'node:fs';
import assert from 'node:assert/strict';

const owner='Jafar-AlMufaraji';
function api(path,...args){
  return JSON.parse(execFileSync('gh',['api',path,...args],{encoding:'utf8',maxBuffer:16777216}));
}
function pages(path){return api(path+'?per_page=100','--paginate','--slurp').flat();}
function collect(){
  const repos=pages('users/'+owner+'/repos').filter(r=>!r.private&&!r.fork&&r.owner.login===owner&&r.name.toLowerCase()!==owner.toLowerCase());
  const languages={};
  let releases=0,stars=0;
  for(const repo of repos){
    const endpoint='repos/'+repo.full_name;
    for(const [name,n] of Object.entries(api(endpoint+'/languages'))) languages[name]=(languages[name]??0)+n;
    releases+=pages(endpoint+'/releases').filter(r=>!r.draft).length;
    stars+=repo.stargazers_count;
  }
  const query='query($user:String!){user(login:$user){contributionsCollection{contributionCalendar{totalContributions}}}}';
  const contributions=api('graphql','-f','query='+query,'-f','user='+owner).data.user.contributionsCollection.contributionCalendar.totalContributions;
  return {repos:repos.map(({name,pushed_at,topics})=>({name,pushed_at,topics})),stars,releases,contributions,languages};
}
const config=JSON.parse(readFileSync('skills.json','utf8'));
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const gold='#E6C48A',white='#F4F6FC',muted='#B3C2DC';
const palette=[gold,'#999BE7','#74B9C9','#E9A999','#B8CDA2','#9BADCE'];
function model(d){
  const names=Object.keys(d.languages).sort((a,b)=>d.languages[b]-d.languages[a]);
  const total=Object.values(d.languages).reduce((s,n)=>s+n,0);
  const tags=new Set(d.repos.flatMap(r=>r.topics||[]));
  const skills=[...new Set([...names,...Object.entries(config.topics).filter(([k])=>tags.has(k)).map(([,v])=>v),...config.manual])];
  const recent=d.repos.slice().sort((a,b)=>b.pushed_at.localeCompare(a.pushed_at)).slice(0,3);
  const lang=names.slice(0,5).map(n=>[n,d.languages[n]]);
  if(names.length>5)lang.push(['Other',names.slice(5).reduce((s,n)=>s+d.languages[n],0)]);
  return {total,skills,recent,lang};
}
function toolbox(skills,languages){
  const source=new Set(languages);
  const labels=Object.keys(config.categories);
  const groups=new Map([...labels,'Other tools'].map(k=>[k,[]]));
  for(const skill of new Set(skills)){
    const label=labels.find(k=>config.categories[k].includes(skill))
      ?? (source.has(skill)?'Languages':'Other tools');
    groups.get(label).push(skill);
  }
  return [...groups].filter(([,items])=>items.length);
}
function layout(skills,languages){
  return toolbox(skills,languages).map(([label,items])=>{
    let x=362,line=0;
    const chips=items.map(item=>{
      const width=Math.min(680,Math.ceil([...item].reduce((n,c)=>n+(/[MW@]/.test(c)?19:/[il .]/.test(c)?6:12),34)));
      if(x+width>1064){x=362;line++;}
      const chip={x,line,width,item};
      x+=width+11;
      return chip;
    });
    return {label,chips,height:70+line*51};
  });
}
function render(d){
  const {total,skills,recent,lang}=model(d);
  const panels=[];
  const text=(x,y,s,size=22,c=white,weight=500)=>panels.push(`<text x="${x}" y="${y}" font-size="${size}" font-weight="${weight}" fill="${c}">${esc(s)}</text>`);
  const rect=(x,y,w,h,fill,r=0)=>panels.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}"/>`);
  const title=(x,y,s)=>text(x,y,s,19,gold,700);
  const dot=(x,y,c)=>panels.push(`<circle cx="${x}" cy="${y}" r="6" fill="${c}"/>`);
  const rows=layout(skills,Object.keys(d.languages));
  const y=400+Math.max(0,Math.ceil(lang.length/2)-2)*40;
  const h=y+114+rows.reduce((sum,row)=>sum+row.height,0);
  rect(0,0,1120,h,'#101E35',22);
  [d.repos.length,d.releases,d.stars,d.contributions].forEach((n,i)=>{
    const x=[42,286,528,756][i];
    text(x,65,n.toLocaleString('en-US'),39,white,600);
    text(x,101,['Projects','Releases','Stars','Contributions · past year'][i],21,muted);
  });
  rect(42,134,1036,1,'#31415B');
  title(42,182,'RECENT PROJECTS');
  recent.forEach((r,i)=>{
    let label=r.name.replace(/[-_]+/g,' ').replace(/\b[a-z]/g,m=>m.toUpperCase());
    if(label.length>26)label=label.slice(0,25)+'…';
    text(42,232+i*45,label,22);
    text(408,232+i*45,new Date(r.pushed_at).toLocaleDateString('en-US',{month:'short',day:'numeric',timeZone:'UTC'}),19,muted);
  });
  rect(524,170,1,y-227,'#31415B');
  title(570,182,'LANGUAGES BY SOURCE SIZE');
  let start=570;
  lang.forEach(([n,v],i)=>{
    const portion=total?v/total:0;
    rect(start,213,508*portion,12,palette[i]);start+=508*portion;
    const x=577+i%2*256,cy=269+Math.floor(i/2)*40;
    dot(x,cy-7,palette[i]);text(x+15,cy,n+'  '+(portion*100).toFixed(2)+'%',20);
  });
  rect(42,y-41,1036,1,'#31415B');
  title(42,y,'TOOLBOX');
  let top=y+26;
  rect(42,top,1036,54,'#272F55',9);
  text(64,top+35,'Category',22,gold,600);
  text(365,top+35,'Technologies & tools',22,gold,600);
  top+=54;
  rows.forEach(({label,chips,height},i)=>{
    if(i%2===0)rect(42,top,1036,height,'#152641');
    text(64,top+height/2+8,label,22,white,600);
    for(const {x,line,width,item} of chips){
      const cy=top+15+line*51;
      rect(x,cy,width,40,'#273859',10);
      text(x+15,cy+28,item,21,'#F1F4FF',500);
    }
    top+=height;
    if(i<rows.length-1)rect(42,top-1,1036,1.5,'#536585');
  });
  rect(338,y+26,1.5,top-y-26,'#617398');
  rect(42,y+79,1036,1.5,'#617398');
  panels.push(`<rect x="42" y="${y+26}" width="1036" height="${top-y-26}" rx="9" fill="none" stroke="#CCB584" stroke-width="2"/>`);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1120" height="${h}" viewBox="0 0 1120 ${h}" role="img"><title>Activity and tools for ${d.repos.length} public projects</title><g font-family="Segoe UI,Arial,sans-serif">${panels.join('\n')}</g></svg>`;
}
if(process.argv.includes('--test')){
  const data={repos:[{name:'New-project',topics:['mysql'],pushed_at:'2026-12-01'}],languages:{Python:50},stars:1,releases:2,contributions:10};
  const result=render(data);
  for(const s of ['New Project','MySQL','Python','100.00%'])assert(result.includes(s));
  assert(!render({...data,languages:{},repos:[]}).includes('NaN'));
  const groups=Object.fromEntries(toolbox(model(data).skills,['Python']));
  assert(groups.Databases.includes('MySQL')&&groups.Databases.includes('Oracle Database'));
  assert.equal(groups.Languages.filter(v=>v==='Python').length,1);
  assert(groups.Languages.includes('Go'));
  assert.deepEqual(toolbox(['Rust'],['Rust']),[['Languages',['Rust']]]);
  assert(layout(Array.from({length:18},(_,i)=>'NewTool'+i),[])[0].height>70);
  console.log('Update and grouping tests passed');
}else{
  const data=collect();
  mkdirSync('generated',{recursive:true});
  writeFileSync('generated/activity.svg',render(data));
  console.log(JSON.stringify(data));
}
