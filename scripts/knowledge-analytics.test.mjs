import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import test from 'node:test';

const source = fs.readFileSync(new URL('../bfl-knowledge-consent.js', import.meta.url), 'utf8');
function fixture(consent = null, search = '') {
  const listeners = new Map(), scripts = [], storage = new Map();
  if (consent) storage.set('bfl_analytics_consent', consent);
  const article = {dataset:{articleSlug:'practical-soil-biology-course', articleLanguage:'en', articleCategory:'soil-biology'}};
  const document = {
    readyState:'loading', cookie:'', documentElement:{lang:'en'},
    head:{appendChild:(el)=>scripts.push(el)},
    createElement:()=>({style:{}}),
    querySelector:(sel)=>sel==='article[data-article-slug]'?article:null,
    addEventListener:(name, fn)=>listeners.set(name, [...(listeners.get(name)||[]), fn])
  };
  const location = new URL('https://wiedza.biofarmlab.pl/en/practical-soil-biology-course/'+search);
  location.reload = ()=>{};
  const window = {document, location, localStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v)}, addEventListener:()=>{}};
  const context = vm.createContext({window,document,location,URL,URLSearchParams,Date,Array,setTimeout:()=>{}});
  vm.runInContext(source,context);
  const events = ()=>window.dataLayer.filter(x=>x[0]==='event');
  const click = (href, data = {}, nested = false) => {
    const link = {href, dataset:data, closest:()=>article};
    const element = {nodeType:1,closest:()=>link};
    const event = {target:nested?{nodeType:3,parentElement:element}:element};
    for (const fn of listeners.get('click')||[]) fn(event);
    return link;
  };
  return {window,document,scripts,events,click,context,listeners};
}

test('undecided and refused consent load no analytics and do not replay clicks after opt-in',()=>{
  for(const consent of [null,'denied']){
    const f=fixture(consent);
    const link=f.click('https://biofarmlab.pl/living-soil-shortcut-en');
    assert.equal(f.scripts.length,0);
    assert.equal(f.events().length,0);
    assert.equal(new URL(link.href).searchParams.get('utm_content'),'practical-soil-biology-course');
    f.window.BioFarmLabConsent.grantAnalytics();
    assert.equal(f.events().length,0);
    f.click('https://biofarmlab.pl/living-soil-shortcut-en');
    assert.equal(f.events().length,1);
    f.window.BioFarmLabConsent.denyAnalytics();
    f.click('https://biofarmlab.pl/living-soil-shortcut-en');
    assert.equal(f.events().length,1);
  }
});

test('an unmarked prose offer link emits one real click with article and product context',()=>{
  const f=fixture('granted');
  f.click('https://livingsoilshortcut.com/',{},true);
  assert.equal(f.events().length,1);
  const [command,name,payload]=f.events()[0];
  assert.equal(command,'event'); assert.equal(name,'knowledge_course_click');
  assert.equal(payload.product_id,'living-soil-shortcut');
  assert.equal(payload.article_slug,'practical-soil-biology-course');
  assert.equal(payload.article_language,'en');
  assert.equal(payload.destination_url,'https://livingsoilshortcut.com/');
  assert.equal(payload.link_url,'https://livingsoilshortcut.com/');
  assert.equal(payload.link_domain,'livingsoilshortcut.com');
  assert.equal(payload.send_to,'G-DZKS3QW6BM');
  assert.ok(!f.events().some(x=>x[1]==='purchase'||x[1]==='begin_checkout'));
});

test('all six LSS offer languages are captured and the Polish course remains a different product',()=>{
  const f=fixture('granted');
  for(const language of ['en','de','fr','es','it','pt'])f.click('https://biofarmlab.pl/living-soil-shortcut-'+language);
  f.click('https://biofarmlab.pl/zywagleba');
  assert.deepEqual(Array.from(f.events(),x=>x[2].product_id),Array(6).fill('living-soil-shortcut').concat('zywa-gleba'));
  assert.ok(f.events().every(x=>x[1]==='knowledge_course_click'));
});

test('campaign labels survive the article-to-offer step without copying unrelated URL data',()=>{
  const f=fixture('granted','?utm_source=instagram&utm_medium=organic&utm_content=soil-post-27&email=private%40example.invalid');
  const link=f.click('https://biofarmlab.pl/living-soil-shortcut-de');
  const url=new URL(link.href);
  assert.equal(url.searchParams.get('utm_source'),'instagram');
  assert.equal(url.searchParams.get('utm_medium'),'organic');
  assert.equal(url.searchParams.get('utm_content'),'soil-post-27');
  assert.equal(url.searchParams.has('email'),false);
  assert.equal(f.events()[0][2].article_url,'https://wiedza.biofarmlab.pl/en/practical-soil-biology-course/');
  const external=f.click('https://example.org/source');
  assert.equal(external.href,'https://example.org/source');
  assert.equal(f.events().length,1);
});

test('other public offers use their existing event families and distinct products',()=>{
  const f=fixture('granted');
  for(const p of ['/machines-fr','/en/windrow-turner-40kw','/laboratorium','/modernheat','/termometr-do-kompostu','/out-of-the-box/tezy'])f.click('https://biofarmlab.pl'+p);
  assert.deepEqual(Array.from(f.events(),x=>[x[1],x[2].product_id]),[
    ['knowledge_machine_click','machines'],['knowledge_machine_click','machines'],['knowledge_lab_click','laboratory'],
    ['knowledge_product_click','modern-heat'],['knowledge_product_click','thermometer'],['knowledge_product_click','debatownia']
  ]);
});

test('loading the shared script twice does not attach a second event sender',()=>{
  const f=fixture('granted');
  vm.runInContext(source,f.context);
  assert.equal(f.listeners.get('click').length,1);
  f.click('https://livingsoilshortcut.com/',{event:'knowledge_course_click'});
  assert.equal(f.events().length,1);
});
