// Validates repository agent skills: discovery layout, frontmatter, licence
// notices, vendored file integrity and the Tailwind source exclusion.
// Usage: node scripts/validate-agent-skills.mjs [--write-lock]
import {createHash} from 'node:crypto';
import {existsSync,lstatSync,readdirSync,readFileSync,realpathSync,writeFileSync} from 'node:fs';
import {join,relative,resolve} from 'node:path';

const root=resolve(import.meta.dirname,'..');
const rel=p=>relative(root,p).split('\\').join('/');
const errors=[];
const fail=m=>errors.push(m);

const CORE=['human-atlas-efficient','human-atlas-design','ui-ux-pro-max','impeccable','web-design-guidelines'];
const CLAUDE_LINKED=['human-atlas-design','ui-ux-pro-max','impeccable','web-design-guidelines'];
const OPTIONAL=['emil/mobile-native','emil/gestures','emil/animation-performance','emil/review-animations','sakuga-vfx'];
const VENDORED={
 '.agents/skills/ui-ux-pro-max':{licence:['LICENSE'],scripts:/^scripts\/[a-z_]+\.py$/},
 '.agents/skills/impeccable':{licence:['LICENSE','NOTICE.md']},
 '.agents/skills/web-design-guidelines':{licence:['LICENSE']},
 '.agents/optional-skills/emil':{licence:['LICENSE']},
 '.agents/optional-skills/sakuga-vfx':{licence:['LICENSE']},
};
const LOCK='.agents/skills-lock.json';
const EXECUTABLE=/\.(js|mjs|cjs|ts|sh|bash|cmd|ps1|exe|py|rb|toml|yaml|yml)$|(^|\/)impeccable$/;

function frontmatter(file){
 const text=readFileSync(file,'utf8');
 const m=/^---\n([\s\S]*?)\n---\n/.exec(text);
 if(!m){fail(`${rel(file)}: missing YAML frontmatter`);return {};}
 const out={};
 for(const line of m[1].split('\n')){const kv=/^([a-z-]+):\s*(.*)$/.exec(line);if(kv)out[kv[1]]=kv[2].replace(/^"(.*)"$/,'$1');}
 return out;
}
function checkSkill(dir,expectName){
 const file=join(dir,'SKILL.md');
 if(!existsSync(file)){fail(`${rel(dir)}: SKILL.md missing`);return;}
 const fm=frontmatter(file);
 if(fm.name!==expectName)fail(`${rel(file)}: name "${fm.name}" should be "${expectName}"`);
 if(!fm.description)fail(`${rel(file)}: description missing`);
 else if(fm.description.length>1024)fail(`${rel(file)}: description over 1024 characters`);
}
function walk(dir){
 // Python bytecode caches from running the search script are local, not vendored.
 return readdirSync(dir,{withFileTypes:true}).filter(e=>e.name!=='__pycache__'&&!e.name.endsWith('.pyc')).flatMap(e=>{const p=join(dir,e.name);return e.isDirectory()?walk(p):[p];});
}

// Core skills: discoverable by Codex in .agents/skills.
const skillsDir=join(root,'.agents/skills');
for(const name of CORE)checkSkill(join(skillsDir,name),name);
for(const name of readdirSync(skillsDir))if(!CORE.includes(name))fail(`.agents/skills/${name}: not registered in validate-agent-skills.mjs`);

// Claude Code discovery through relative symlinks.
const claudeDir=join(root,'.claude/skills');
for(const name of CLAUDE_LINKED){
 const link=join(claudeDir,name);
 if(!existsSync(link)){fail(`.claude/skills/${name}: missing`);continue;}
 if(!lstatSync(link).isSymbolicLink())fail(`.claude/skills/${name}: should be a symlink to .agents/skills/${name}`);
 else if(realpathSync(link)!==realpathSync(join(skillsDir,name)))fail(`.claude/skills/${name}: points to the wrong folder`);
}
for(const name of readdirSync(claudeDir))if(!CLAUDE_LINKED.includes(name))fail(`.claude/skills/${name}: unexpected entry`);

// Optional skills: valid, but outside both discovery folders.
for(const path of OPTIONAL){
 const name=path.split('/').pop();
 checkSkill(join(root,'.agents/optional-skills',path),name);
 if(existsSync(join(skillsDir,name))||existsSync(join(claudeDir,name)))fail(`${name}: optional skill must not be auto-discoverable`);
}

// Vendored folders: licence notices, no unreviewed executables, pinned hashes.
const lock={};
for(const [dir,rule] of Object.entries(VENDORED)){
 const abs=join(root,dir);
 for(const l of rule.licence)if(!existsSync(join(abs,l)))fail(`${dir}: ${l} missing`);
 if(!existsSync(join(abs,'UPSTREAM.md')))fail(`${dir}: UPSTREAM.md missing`);
 for(const file of walk(abs).sort()){
  const inner=rel(file).slice(dir.length+1);
  if(EXECUTABLE.test(inner)&&!(rule.scripts&&rule.scripts.test(inner)))fail(`${rel(file)}: unreviewed executable file`);
  lock[rel(file)]=createHash('sha256').update(readFileSync(file)).digest('hex');
 }
}
if(process.argv.includes('--write-lock')){
 writeFileSync(join(root,LOCK),JSON.stringify({note:'SHA-256 of vendored agent skill files. Regenerate only after reviewing an upstream update (see .agents/THIRD-PARTY-SKILLS.md).',files:lock},null,1)+'\n');
 console.log(`Wrote ${LOCK} (${Object.keys(lock).length} files)`);
}else if(!existsSync(join(root,LOCK)))fail(`${LOCK} missing; run with --write-lock after review`);
else{
 const pinned=JSON.parse(readFileSync(join(root,LOCK),'utf8')).files;
 for(const [f,h] of Object.entries(lock)){if(!(f in pinned))fail(`${f}: not in ${LOCK}`);else if(pinned[f]!==h)fail(`${f}: hash differs from ${LOCK}`);}
 for(const f of Object.keys(pinned))if(!(f in lock))fail(`${f}: in ${LOCK} but missing`);
}

// Skill text must stay out of production CSS.
const css=readFileSync(join(root,'app/globals.css'),'utf8');
for(const d of ['../.agents','../.claude'])if(!css.includes(`@source not "${d}";`))fail(`app/globals.css: missing @source not "${d}"`);

if(errors.length){console.error(errors.map(e=>'✗ '+e).join('\n'));process.exit(1);}
console.log(`Agent skills valid: ${CORE.length} core, ${CLAUDE_LINKED.length} linked for Claude Code, ${OPTIONAL.length} optional, ${Object.keys(lock).length} vendored files pinned.`);
