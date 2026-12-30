import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source = fs.readFileSync(new URL('../js/home.js', import.meta.url), 'utf8');
const runnable = source.replace(/^import [^\n]*\n/gm, '');
assert.match(source, /getDocFromServer/);
assert.doesNotMatch(source, /\b(?:getDocs|documentId|query)\(/);
function fakeElement() {
    return {
        classList: { remove(key) { this.removed = key; } },
        style: {}, hidden: false, attrs: {},
        setAttribute(name, value) { this.attrs[name] = value; },
        prepend(child) { this.notice = child; },
    };
}
async function run(config, records, { failConfig=false } = {}) {
    const nodes = new Map();
    const main = fakeElement();
    nodes.set('main-content', main);
    const prefixes = ['hero', 'card1','card2','card3','top1','top2','top3','top4','top5','top6'];
    for (const prefix of prefixes) for (const suffix of ['link','image','title','tagline','badge'])
        nodes.set(prefix+'-'+suffix, fakeElement());
    const calls = [];
    const doc = (_db, collection, id) => ({ collection, id });
    const getDocFromServer = async ref => {
        calls.push(ref);
        if (ref.collection === 'test_homepage') {
            if (failConfig) throw new Error('unavailable');
            return {exists:() => config !== null, data:() => config};
        }
        const data = records[ref.id];
        if (data instanceof Error) throw data;
        return {exists:() => data != null, data:() => data};
    };
    await vm.runInNewContext(runnable, {
        db:{}, doc, getDocFromServer, console:{log(){},error(){}},
        document:{getElementById:id=>nodes.get(id)??null,createElement:fakeElement},
        window: {addEventListener(){}},
    });
    assert.equal(main.classList.removed, 'is-loading');
    return {nodes,main,calls};
}
const allowed = title => ({title, status:'published', tagline:'Summary', imageUrl:'https://example.test/parody.png', category:'satire'});
const codedError = code => Object.assign(new Error(code), {code});
const records = { a: allowed('Published A'), b: codedError('permission-denied'), c:null, d:{status:'restricted',title:'Restricted'}, e:allowed('Published E'), f:{status:'draft',title:'Draft'}, g: {...allowed('Published G'),id:'forged'}};
const mixed = await run({hero:'a',featured:['b','c','d','e','f','a','g'],top_month:['g','e','d']},records);
assert.equal(mixed.nodes.get('hero-link').attrs.href,'/article?title=Published-A&id=a');
assert.equal(mixed.nodes.get('card1-title').textContent,'Published E');
assert.equal(mixed.nodes.get('card2-title').textContent,'Published A');
assert.equal(mixed.nodes.get('card3-link').attrs.href,'/article?title=Published-G&id=g');
assert.equal(mixed.nodes.get('top3-link').hidden,true);
assert.equal(mixed.nodes.get('top3-link').style.display,'none');
assert.equal(mixed.calls.filter(x=>x.collection==='articles' && x.id==='a').length,1);
assert.equal(mixed.main.notice,undefined);
const allDenied=await run({hero:'b',featured:['c','d','f'],top_month:['b']},records);
assert.equal(allDenied.nodes.get('hero-link').hidden,true);
assert.equal(allDenied.main.notice.textContent,'No articles are available right now.');
const offline=await run({hero:'a'},records,{failConfig:true});
assert.equal(offline.nodes.get('hero-link').hidden,true);
assert.equal(offline.nodes.get('card1-link').hidden,true);
assert.equal(offline.main.notice.textContent,'Articles are temporarily unavailable.');
const missing=await run(null,records);
assert.equal(missing.main.notice.textContent,'Articles are temporarily unavailable.');
const empty=await run({hero:null,featured:[],top_month:[]},records);
assert.equal(empty.main.notice.textContent,'No articles are available right now.');
const malformed=await run({hero:'bad/path',featured:'bad',top_month:['e','bad/path',123]},records);
assert.equal(malformed.nodes.get('top1-title').textContent,'Published E');
assert.equal(malformed.calls.filter(x=>x.collection==='articles').length,1);
const many = Array.from({length:75}, (_,i)=>'feat'+i);
const manyRecords = Object.fromEntries(many.map(id=>[id,allowed(id)]));
const oversized = await run({featured:many},manyRecords);
assert.equal(oversized.calls.filter(x=>x.collection==='articles').length,3);
assert.equal(oversized.nodes.get('card3-title').textContent,'feat2');

const top = Array.from({length:75}, (_,i)=>'top'+i);
const capped = await run({hero:'hero',featured:many,top_month:top},{});
assert.equal(capped.calls.filter(x=>x.collection==='articles').length,28);
assert.equal(capped.main.notice.textContent,'No articles are available right now.');

const shared = await run({hero:'a',featured:['a','a',...many],top_month:['a',...many]}, {...records,...manyRecords});
assert.equal(shared.calls.filter(x=>x.collection==='articles').length,6);
assert.equal(shared.calls.filter(x=>x.collection==='articles' && x.id==='a').length,1);
assert.equal(shared.nodes.get('top6-title').textContent,'feat4');

const rawOversized = await run({featured:[...Array(64).fill('bad/path'),'a']},records);
assert.equal(rawOversized.calls.filter(x=>x.collection==='articles').length,0);

const allTransient = await run({hero:'a',featured:['b'],top_month:['c']},{a:codedError('unavailable'),b:codedError('deadline-exceeded'),c:codedError('firestore/unavailable')});
assert.equal(allTransient.nodes.get('hero-link').hidden,true);
assert.equal(allTransient.main.notice.textContent,'Articles are temporarily unavailable.');

const uncertain = await run({hero:'a',featured:['b','c']},{a:codedError('permission-denied'),b:codedError('not-found'),c:new Error('transport failure')});
assert.equal(uncertain.main.notice.textContent,'Articles are temporarily unavailable.');

const partial = await run({hero:'a',featured:['b','c','d']},{a:codedError('unavailable'),b:codedError('permission-denied'),c:allowed('Available C'),d:allowed('Available D')});
assert.equal(partial.nodes.get('hero-link').hidden,true);
assert.equal(partial.nodes.get('card1-title').textContent,'Available C');
assert.equal(partial.nodes.get('card2-title').textContent,'Available D');
assert.equal(partial.main.notice,undefined);
const unsafeIds = await run({hero:'abc&status=x',featured:['../draft','__proto__/x','a%2Fb','e'],top_month:['x'.repeat(129),'g']},records);
assert.equal(unsafeIds.nodes.get('hero-link').hidden,true);
assert.equal(unsafeIds.nodes.get('card1-title').textContent,'Published E');
assert.equal(unsafeIds.nodes.get('top1-title').textContent,'Published G');
assert.deepEqual(unsafeIds.calls.filter(x=>x.collection==='articles').map(x=>x.id),['e','g']);
const invalidCardFields=await run({featured:['a','b']},{a:{status:'published',title:{malformed:true},category:48,createdAt:{toDate:'invalid'},monthKey:'2026-12&other=evil',imageUrl:{private:'fixture'},authorUid:'private-fixture'},b:allowed('Published B')});
assert.equal(invalidCardFields.nodes.get('card1-title').textContent,'Untitled');
assert.equal(invalidCardFields.nodes.get('card1-link').attrs.href,'/article?id=a');
assert.equal(invalidCardFields.nodes.get('card2-title').textContent,'Published B');
const oldDate=await run({hero:'a',featured:['b']},{a:{...allowed('A title'),monthKey:'2026-12'},b:{...allowed('B title'),monthKey:'2026-12&x=evil'}});
assert.equal(oldDate.nodes.get('hero-link').attrs.href,'/article?title=A-title&date=2026-12&id=a');
assert.equal(oldDate.nodes.get('card1-link').attrs.href,'/article?title=B-title&id=b');
console.log('16 homepage mock regression cases passed (actual init entrypoint with synthetic SDK and DOM adapters)');
