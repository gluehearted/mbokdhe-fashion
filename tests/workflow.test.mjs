import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import sharp from 'sharp';
import { randomUUID, createHash } from 'node:crypto';
const { parseBatch, parseOrder, parseOrderSummary, CrmError, PendingBatchError } = (await import(pathToFileURL(join(process.env.CRM_TEST_BUILD_DIR,'contracts.js')).href)).default;
const { saveBatch, uploadAll } = (await import(pathToFileURL(join(process.env.CRM_TEST_BUILD_DIR,'batch-workflow.js')).href)).default;
const { sanitizePhoto } = (await import(pathToFileURL(join(process.env.CRM_TEST_BUILD_DIR,'image.js')).href)).default;

test('server validation rejects duplicate drafts, malicious amounts and mismatched IDs',()=>{
  const item={draftId:randomUUID(),description:'',hasPhoto:false};
  const p={shopOrigin:'Supplier',capitalPrice:25000,price:50000,items:[item]};
  assert.equal(parseBatch(p).items.length,1);
  for(const price of [-1,1.5,NaN,Infinity,2147483648,'50000']) assert.throws(()=>parseBatch({...p,price}));
  assert.throws(()=>parseBatch({...p,items:[item,item]}));
  const order={customerId:'c',products:[{productId:'p',discount:0}],shippingCost:0,status:'Menunggu',dpAmount:0};
  assert.equal(parseOrder(order).products.length,1);
  assert.throws(()=>parseOrder({...order,productIds:['wrong']}));
  assert.throws(()=>parseOrder({...order,products:[{productId:'p',discount:-1}]}));
});

function adapter(overrides={}){
  const events=[];
  const a={prepare:async()=>({status:'pending',attemptId:'attempt'}),upload:async()=>{events.push('upload')},commit:async()=>{events.push('commit');return ['product']},fail:async()=>{events.push('abort');return 'failed'},recover:async()=>['existing'],cleanup:async()=>{events.push('cleanup')},...overrides};
  return {a,events};
}
test('one failed concurrent upload waits for active workers before abort/cleanup',async()=>{
  let finished=false; const {a,events}=adapter({upload:async()=>uploadAll([1,2,3],async item=>{
    if(item===1) throw new Error('upload failed');
    await new Promise(resolve=>setTimeout(resolve,15)); finished=true;
  }),cleanup:async()=>{assert(finished);events.push('cleanup')}});
  await assert.rejects(saveBatch(a),/upload failed/);
  assert.deepEqual(events,['abort','cleanup']);
});
test('database failure aborts batch and preserves durable cleanup when removal fails',async()=>{
  const {a,events}=adapter({commit:async()=>{throw new Error('db failed')},cleanup:async()=>{events.push('cleanup');throw new Error('offline')}});
  await assert.rejects(saveBatch(a),/db failed/);assert.deepEqual(events,['upload','abort','cleanup']);
});
test('lost response after commit recovers original products and never removes photos',async()=>{
  const {a,events}=adapter({commit:async()=>{throw new Error('response lost')},fail:async()=>{events.push('abort-check');return 'committed'}});
  assert.deepEqual(await saveBatch(a),['existing']);assert(!events.includes('cleanup'));
});
test('unknown abort result locks retry and never deletes potentially committed photos',async()=>{
  const {a,events}=adapter({commit:async()=>{throw new Error('offline')},fail:async()=>{throw new Error('offline')}});
  await assert.rejects(saveBatch(a),PendingBatchError);assert(!events.includes('cleanup'));
});
test('idempotent replay does not upload again; ambiguous prepare is retained for retry',async()=>{
  const {a,events}=adapter({prepare:async()=>({status:'committed',result:['existing']})});
  assert.deepEqual(await saveBatch(a),['existing']);assert.equal(events.length,0);
  await assert.rejects(saveBatch(adapter({prepare:async()=>{throw new CrmError('offline',503)}}).a),PendingBatchError);
});
test('image decoder rejects disguised files and strips source metadata',async()=>{
  await assert.rejects(sanitizePhoto(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"></svg>')));
  await assert.rejects(sanitizePhoto(Buffer.from('not an image')));
  const jpeg=await sharp({create:{width:1500,height:1000,channels:3,background:'red'}}).jpeg().withMetadata().toBuffer();
  const output=await sanitizePhoto(jpeg);const metadata=await sharp(output).metadata();
  assert.equal(metadata.format,'webp');assert(metadata.width<=1000);assert.equal(metadata.exif,undefined);assert.equal(metadata.icc,undefined);
});

test('v2 prices belong to each item; legacy canonical bytes and hash remain unchanged', () => {
  const first = { draftId: '11111111-1111-4111-8111-111111111111', description: '', hasPhoto: false };
  const legacy = { shopOrigin: 'b', capitalPrice: 35000, price: 50000, items: [first] };
  const canonical = '{"shopOrigin":"b","capitalPrice":35000,"price":50000,"items":[{"draftId":"11111111-1111-4111-8111-111111111111","description":"","hasPhoto":false}]}';
  assert.equal(JSON.stringify(parseBatch(legacy)), canonical);
  assert.equal(createHash('sha256').update(JSON.stringify(parseBatch(legacy))).digest('hex'), createHash('sha256').update(canonical).digest('hex'));
  const input = { version: 2, shopOrigin: 'b', items: [
    { ...first, capitalPrice: 35000, price: 50000 },
    { ...first, draftId: randomUUID(), capitalPrice: 40000, price: 60000 },
  ] };
  const parsed = parseBatch(input);
  assert.deepEqual(parsed.items.map(i => [i.capitalPrice, i.price]), [[35000,50000],[40000,60000]]);
  assert.equal(parsed.capitalPrice, undefined);
  for (const price of [-1, 0, 1.5, NaN, Infinity, 2147483648, '60000', undefined]) {
    assert.throws(() => parseBatch({ ...input, items: [input.items[0], { ...input.items[1], price }] }));
  }
  assert.throws(() => parseBatch({ ...input, items: [{ ...input.items[0], capitalPrice: -1 }] }));
  for (const version of [1, 3, '2', null]) assert.throws(() => parseBatch({ ...input, version }));
});

test('origin guard accepts bound preview host while rejecting cross-site and forwarded-host spoofing', async () => {
  const { isSameOrigin } = (await import(pathToFileURL(join(process.env.CRM_TEST_BUILD_DIR,'origin.js')).href)).default;
  const req = (origin, extra = {}) => new Request('http://localhost:3301/api/products/batch', { headers: { ...(origin ? {origin} : {}), host:'127.0.0.1:3301', ...extra } });
  assert(isSameOrigin(req('http://127.0.0.1:3301')));
  for (const origin of [undefined,'null','http://evil.test','http://127.0.0.1:3302','https://127.0.0.1:3301','http://127.0.0.1:3301/path']) assert(!isSameOrigin(req(origin)));
  assert(!isSameOrigin(req('http://127.0.0.1:3301', {'sec-fetch-site':'cross-site'})));
  assert(!isSameOrigin(req('http://evil.test', {'x-forwarded-host':'evil.test'})));
  assert(isSameOrigin(new Request('https://crm.example.test/api/orders', {headers:{origin:'https://crm.example.test',host:'crm.example.test'}})));
});

test('inline classification accepts only known fields/options and explicit legacy compare values', async () => {
  const { parseClassificationChange } = (await import(pathToFileURL(join(process.env.CRM_TEST_BUILD_DIR,'customer-classification.js')).href)).default;
  const change = {field:'behavioral',value:'Price Sensitive',expectedValue:'Loyal'};
  assert.deepEqual(parseClassificationChange(change), change);
  assert.deepEqual(parseClassificationChange({field:'relationshipStatus',value:null,expectedValue:'Active'}),{field:'relationshipStatus',value:null,expectedValue:'Active'});
  for (const invalid of [
    {...change,field:'name'}, {...change,value:'Unknown'}, {...change,value:3}, {...change,value:''},
    {...change,expectedValue:undefined}, {...change,expectedValue:123}, {...change,name:'Overwrite'},
    {field:'relationshipStatus',value:'Price Sensitive',expectedValue:null}, null, [],
  ]) assert.throws(() => parseClassificationChange(invalid));
});
test('typed customer statistics retain settled status, discount clamp and legacy total fallback', async () => {
  const { customerStatistics } = (await import(pathToFileURL(join(process.env.CRM_TEST_BUILD_DIR,'customer-statistics.js')).href)).default;
  assert.deepEqual(customerStatistics(null),{totalTransactions:0,totalSpending:0});
  assert.deepEqual(customerStatistics([
    {status:'Dikirim',products:[{price:70000,discount:5000},{price:10000,discount:20000}],shippingCost:10000,totalPrice:999},
    {status:'Siap_Kirim',products:[],totalPrice:45000},
    {status:'Menunggu',totalPrice:900000}, {status:'Dibatalkan',totalPrice:800000},
  ]),{totalTransactions:2,totalSpending:120000});
});

test('inline text limits, normalization, control bytes and field isolation', async () => {
  const { parseClassificationChange } = (await import(pathToFileURL(join(process.env.CRM_TEST_BUILD_DIR,'customer-classification.js')).href)).default;
  for (const [field,max] of [['consumerType',120],['crisisStatus',2000]]) {
    const base = {field,value:'  Retail  ',expectedValue:null};
    assert.equal(parseClassificationChange(base).value,'Retail');
    assert.equal(parseClassificationChange({...base,value:'   '}).value,null);
    assert.equal(parseClassificationChange({...base,value:null}).value,null);
    assert.equal(parseClassificationChange({...base,value:'x'.repeat(max)}).value.length,max);
    for (const value of ['x'.repeat(max+1),'text\u0000byte','text\u0007byte',123,{},undefined]) assert.throws(()=>parseClassificationChange({...base,value}));
    assert.throws(()=>parseClassificationChange({...base,name:'Overwrite'}));
    assert.throws(()=>parseClassificationChange({...base,expectedValue:undefined}));
  }
  assert.throws(()=>parseClassificationChange({field:'consumerType',value:'Line 1\nLine 2',expectedValue:null}));
  const text = '<img src=x onerror=alert(1)>\nCatatan & \"kutipan\"';
  assert.equal(parseClassificationChange({field:'crisisStatus',value:text,expectedValue:'Normal'}).value,text);
});

test('simple order and summary changes accept zero shipping while validating explicit totals', () => {
  const payload = { customerId: 'customer', courier: 'JNE', shippingCost: 0, merchandiseSubtotal: 150000, status: 'DP', dpAmount: 50000 };
  assert.equal(parseOrderSummary(payload).shippingCost, 0);
  assert.throws(() => parseOrderSummary({ ...payload, merchandiseSubtotal: -1 }), /rupiah bulat/);
  assert.throws(() => parseOrderSummary({ ...payload, shippingCost: undefined }), /Ongkir/);
  assert.deepEqual(parseOrderSummary({ ship: true, trackingNo: 'ignore' }, true), { ship: true });
  assert.deepEqual(parseOrderSummary({ expectedUpdatedAt: '2026-12-11T10:20:30', notes: 'Edit' }, true),
    { expectedUpdatedAt: '2026-12-11T10:20:30', notes: 'Edit' });
});

test('dashboard uses the WIB week, sums stored tagihan, and recognizes legacy ready statuses', async () => {
  const { dashboardWeek, accumulateDashboardOrders } = (await import(pathToFileURL(join(process.env.CRM_TEST_BUILD_DIR,'dashboard.js')).href)).default;
  const week = dashboardWeek(new Date('2026-12-13T17:02:00Z'));
  assert.equal(week.today, '2026-12-14');
  assert.equal(week.start, '2026-12-13T17:00:00.000Z');
  assert.equal(week.end, '2026-12-20T17:00:00.000Z');
  accumulateDashboardOrders(new Map(week.days.map(day => [day.date, day])), [
    { createdAt: '2026-12-13T16:59:59Z', status: 'Siap Kirim', totalPrice: 100000 },
    { createdAt: '2026-12-13T17:00:00', status: 'Siap_Packing', totalPrice: 62000 },
    { createdAt: '2026-12-14T00:01:00+07:00', status: 'Cancelled', totalPrice: 56000 },
    { createdAt: '2026-12-14 00:01:00+07', status: 'DP', totalPrice: 100000 },
    { createdAt: '2026-12-20T17:00:00Z', status: 'Siap Kirim', totalPrice: 240000 },
  ]);
  assert.deepEqual(week.days[0], { date: '2026-12-14', spending: 162000, ready: 1 });
  assert.equal(week.days.slice(1).reduce((sum, day) => sum + day.spending + day.ready, 0), 0);
});

test('WhatsApp draft targets the normalized recipient with quantity, merchandise subtotal and shipping', async () => {
  const { whatsappOrderLabel } = (await import(pathToFileURL(join(process.env.CRM_TEST_BUILD_DIR,'whatsapp-label.js')).href)).default;
  const link = new URL(whatsappOrderLabel('0812-0000-0000', 3, 150000, 12000));
  assert.equal(link.origin, 'https://wa.me');
  assert.equal(link.pathname, '/6281200000000');
  const lines = link.searchParams.get('text').split('\n');
  assert.equal(lines.length, 4);
  assert.equal(lines[1], 'Jumlah tas: 3');
  assert.match(lines[2], /^Total harga barang: Rp\s*150\.000$/);
  assert.match(lines[3], /^Ongkos kirim: Rp\s*12\.000$/);
  assert.equal(whatsappOrderLabel('', 3, 150000, 12000), null);
  assert.equal(whatsappOrderLabel('+6281200000000', 0, 150000, 12000), null);
});

test('edit ongkir is separate from the customer default and a corrected subtotal drives customer spending', async () => {
  const update = parseOrderSummary({ expectedUpdatedAt: '2026-12-11T10:20:30', merchandiseSubtotal: 72500, shippingCostOverride: 0 }, true);
  assert.deepEqual(update, { expectedUpdatedAt: '2026-12-11T10:20:30', merchandiseSubtotal: 72500, shippingCostOverride: 0 });
  assert.throws(() => parseOrderSummary({ expectedUpdatedAt: '2026-12-11T10:20:30', shippingCostOverride: -1 }, true), /Ongkir/);
  const { customerStatistics } = (await import(pathToFileURL(join(process.env.CRM_TEST_BUILD_DIR,'customer-statistics.js')).href)).default;
  assert.deepEqual(customerStatistics([{ status: 'Dikirim', totalPrice: 72500, merchandiseSubtotal: 72500, shippingCost: 0, products: [{ price: 50000 }] }]),
    { totalTransactions: 1, totalSpending: 72500 });
});
