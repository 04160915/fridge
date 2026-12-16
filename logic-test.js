/* 逻辑测试：把两个页面的真实脚本拿出来，在 Node 里跑 */
const fs = require('fs');
const path = require('path');
const { makeWindow } = require('./test-infra.js');

const DIR = __dirname;
const fail = [];
const AsyncFunction = Object.getPrototypeOf(async function(){}).constructor;

function extractScript(html){
  const re = /<script>([\s\S]*?)<\/script>/g;
  let m, last = null;
  while ((m = re.exec(html))) last = m[1];
  return last;
}

function runPage(file, testCode, extra = {}){
  const html = fs.readFileSync(path.join(DIR, file), 'utf8');
  const inline = extractScript(html);
  const data = fs.readFileSync(path.join(DIR, 'data.js'), 'utf8');
  const win = makeWindow();
  win.console = console;
  const fetchFn = extra.fetch || (async () => { throw new Error('fetch is not mocked'); });
  const fn = new AsyncFunction(
    'window', 'document', 'localStorage', 'navigator', 'alert', 'console', 'setTimeout', 'clearTimeout', 'fetch',
    '"use strict";\n' + data + '\n' + inline + '\n' + testCode
  );
  return fn(win, win.document, win.localStorage, win.navigator, win.alert, console, win.setTimeout, win.clearTimeout, fetchFn);
}

async function main(){
/* ============ A ============ */
console.log('\n=== A · AI 菜谱生成版 ===');
try {
  const calls = [];
  const mockFetch = async (url, options) => {
    const body = JSON.parse(options.body);
    calls.push({ url, body });
    const isExp = body.group === 'expiring';
    const expNames = isExp ? body.expiring.slice(0, 2) : [];
    const otherNames = body.other.slice(0, 2);
    const recipes = [0, 1, 2].map(i => ({
      name: (isExp ? '番茄' : '土豆') + '测试菜' + body.batch + '-' + (i + 1),
      tools: body.tools.slice(0, 1),
      ingredients: isExp ? expNames.concat(otherNames.slice(0, 1)) : otherNames.concat(i === 0 ? ['牛奶'] : []),
      missing: (!isExp && i === 0) ? ['牛奶'] : [],
      steps: ['步骤一', '步骤二'],
      sources: ['https://example.com/recipe']
    }));
    return { ok: true, status: 200, json: async () => ({ recipes, batch: body.batch }) };
  };
  mockFetch.calls = calls;

  await runPage('a.html', `
    const T = window.__test;
    console.log('菜谱总数', RECIPE_OBJ.length);
    console.log('食材总数', ING.length);
    if (RECIPE_OBJ.length < 55) throw new Error('菜谱太少: ' + RECIPE_OBJ.length);
    const ingIds = new Set(ING.map(i => i[0]));
    RECIPE_OBJ.forEach(r => Object.keys(r.need).forEach(id => {
      if (!ingIds.has(id)) throw new Error('菜谱 ' + r.name + ' 引用了不存在的食材 ' + id);
    }));
    const usedIng = new Set();
    RECIPE_OBJ.forEach(r => Object.keys(r.need).forEach(id => usedIng.add(id)));
    const orphan = [...ingIds].filter(id => !usedIng.has(id));
    console.log('暂无菜谱的食材', orphan.length, '样');
    console.log('分类:', CATS.map(c => c.name + '=' + ING.filter(i => i[2] === c.id).length).join(' / '));
    if (COMMON_IDS.length !== 29) throw new Error('常用食材不是 29 样');
    console.log('常用:', COMMON_IDS.map(id => ING_MAP[id].name).join(','));
    if (CATS.some(c => c.name === '调料') || ING.some(i => i[2] === 'cond')) throw new Error('调料分类或食材没有删除');
    const meat = ING.filter(i => i[2] === 'meat');
    if (meat.length !== 70) throw new Error('肉禽蛋数量不对: ' + meat.length);
    if (meat[0][1] !== '鸡蛋') throw new Error('肉禽蛋第一项不是鸡蛋');
    if (meat.some(i => ['三黄鸡','牛蛙','整鸭','牛百叶','猪大肠','鸡架','猪肘'].includes(i[1]))) throw new Error('截图选中的食材仍然存在');
    const sea = ING.filter(i => i[2] === 'sea').map(i => i[1]).join(',');
    if (sea !== '鱼,虾,蟹,鱿鱼,海带,紫菜') throw new Error('海鲜顺序不对: ' + sea);

    // AI 生成：使用 mock fetch，验证两组、3 道/批、最多 5 批
    T.loadDemo();
    T.S.flavors.add('清淡');
    await T.generateAiRecipes();
    if (fetch.calls.length !== 2) throw new Error('应同时请求两个分组，实际 ' + fetch.calls.length);
    const expReq = fetch.calls.find(c => c.body.group === 'expiring');
    const otherReq = fetch.calls.find(c => c.body.group === 'other');
    if (!expReq || !otherReq) throw new Error('缺少分组请求');
    if (!expReq.body.flavors.includes('清淡')) throw new Error('口味偏好没有传给后端');
    if (!expReq.body.tools.includes('煮锅')) throw new Error('厨具没有传给后端');
    if (!['西红柿','青菜','豆腐'].every(n => expReq.body.expiring.includes(n))) throw new Error('临期食材分组不正确');
    if (T.AI.expiring.recipes.length !== 3 || T.AI.other.recipes.length !== 3) throw new Error('首次生成不是 3 道');
    if (document.querySelector('#aiProgressExpiring').textContent !== '第 1/5 批') throw new Error('批次数显示不对');
    const expHtml = document.querySelector('#aiRecipesExpiring').children.map(x => x.innerHTML).join('|');
    const otherHtml = document.querySelector('#aiRecipesOther').children.map(x => x.innerHTML).join('|');
    if (!expHtml.includes('番茄测试菜1-1')) throw new Error('临期菜谱没有渲染');
    if (!expHtml.includes('class="ing-tag exp"') || !expHtml.includes('class="ing-tag on"')) throw new Error('食材颜色分类没有渲染');
    if (!otherHtml.includes('class="ing-tag miss"') || !otherHtml.includes('缺 牛奶')) throw new Error('缺少原料没有标红显示');
    if (!otherHtml.includes('参考来源')) throw new Error('来源没有渲染');
    await T.loadAiBatch('expiring');
    await T.loadAiBatch('expiring');
    await T.loadAiBatch('expiring');
    await T.loadAiBatch('expiring');
    if (T.AI.expiring.batch !== 5) throw new Error('没有达到 5 批');
    const callCountAtFive = fetch.calls.length;
    await T.loadAiBatch('expiring');
    if (fetch.calls.length !== callCountAtFive) throw new Error('第 6 批仍然发起了请求');
    if (!document.querySelector('#btnAiNextExpiring').disabled) throw new Error('5 批后按钮应禁用');
    console.log('AI 分组/3道/5批/缺料渲染 通过');

    // 自定义食材 / 分类：添加“提拉米苏”到新分类“甜品”，并设为常用
    T.modalCat = '__custom__';
    document.querySelector('#customName').value = '提拉米苏';
    document.querySelector('#customCatName').value = '甜品';
    document.querySelector('#customCommon').checked = true;
    T.addCustomIngredient();
    const customItem = T.custom.items[0];
    if (!customItem || customItem.name !== '提拉米苏' || !customItem.common) throw new Error('自定义食材没有添加成功');
    if (!CATS.some(c => c.name === '甜品')) throw new Error('自定义分类没有生成');
    if (!COMMON_IDS.includes(customItem.id)) throw new Error('自定义食材没有进入常用');
    if (!ING.some(i => i[0] === customItem.id && i[2] === customItem.cat)) throw new Error('自定义食材没有进入甜品分类');
    T.openCustomModal();
    if (!document.querySelector('#customModal').classList.contains('on')) throw new Error('自定义弹窗没有打开');
    T.renderGrid();
    const commonHtml = document.querySelector('#grid').children.map(x => x.innerHTML).join('|');
    if (!commonHtml.includes('提拉米苏')) throw new Error('常用栏没有显示提拉米苏');
    if (!commonHtml.includes('chip-del')) throw new Error('自定义食材缺少删除符号');
    T.S.cat = customItem.cat;
    T.renderGrid();
    const dessertHtml = document.querySelector('#grid').children.map(x => x.innerHTML).join('|');
    if (!dessertHtml.includes('提拉米苏')) throw new Error('甜品栏没有显示提拉米苏');
    const catsHtml = document.querySelector('#cats').children.map(x => x.innerHTML).join('|');
    if (!catsHtml.includes('甜品') || !catsHtml.includes('cat-del')) throw new Error('自定义分类缺少删除符号');
    T.deleteCustomItem(customItem.id);
    if (T.custom.items.length || ING.some(i => i[0] === customItem.id) || COMMON_IDS.includes(customItem.id)) throw new Error('删除自定义食材失败');
    T.deleteCustomCategory(customItem.cat);
    if (T.custom.cats.length || CATS.some(c => c.name === '甜品')) throw new Error('删除自定义分类失败');
    if (T.S.cat !== 'common') throw new Error('删除当前分类后没有回到常用');
    console.log('自定义功能: 添加/常用/分类/删除 通过');

    // 口味偏好基础选项
    if (FLAVORS.join(',') !== '清淡,甜口,麻辣') throw new Error('口味偏好基础选项不对');
    if (!(T.S.flavors instanceof Set)) throw new Error('口味偏好状态缺失');

    // 自定义厨具
    T.openOptionModal('tool');
    if (!document.querySelector('#optionModal').classList.contains('on')) throw new Error('自定义厨具弹窗没有打开');
    document.querySelector('#optionName').value = '蒸烤箱';
    T.addOption();
    if (!TOOLS.includes('蒸烤箱') || !T.custom.tools.includes('蒸烤箱')) throw new Error('自定义厨具没有添加成功');
    T.renderTools();
    const toolsHtml = document.querySelector('#tools').children.map(x => x.innerHTML).join('|');
    if (!toolsHtml.includes('蒸烤箱') || !toolsHtml.includes('tool-del')) throw new Error('自定义厨具缺少删除符号');
    T.deleteOption('tool', '蒸烤箱');
    if (TOOLS.includes('蒸烤箱') || T.custom.tools.includes('蒸烤箱')) throw new Error('删除自定义厨具失败');

    // 自定义口味
    T.openOptionModal('flavor');
    document.querySelector('#optionName').value = '酸甜';
    T.addOption();
    if (!FLAVORS.includes('酸甜') || !T.custom.flavors.includes('酸甜')) throw new Error('自定义口味没有添加成功');
    T.renderFlavors();
    const flavorsHtml = document.querySelector('#flavors').children.map(x => x.innerHTML).join('|');
    if (!['清淡','甜口','麻辣','酸甜'].every(x => flavorsHtml.includes(x))) throw new Error('口味偏好选项不完整');
    if (!flavorsHtml.includes('tool-del')) throw new Error('自定义口味缺少删除符号');
    T.deleteOption('flavor', '酸甜');
    if (FLAVORS.includes('酸甜') || T.custom.flavors.includes('酸甜')) throw new Error('删除自定义口味失败');
    console.log('自定义厨具/口味: 添加/删除 通过');
  `, { fetch: mockFetch });
} catch (e) { fail.push('A 脚本执行'); console.log('  FAIL 执行异常:', e.message); }

/* ============ B ============ */
console.log('\n=== B · 清空冰箱挑战 ===');
try {
  await runPage('b.html', `
    const T = window.__test;
    const S0 = T.S;
    console.log('初始库存', S0.stock.length, '临期', S0.stock.filter(s=>s.exp).length, '手牌', S0.cards.length);
    console.log('第一天牌面:', S0.cards.map(c => c.r.name + '(+' + c.gain + ')').join(' / '));
    if (S0.cards.length === 0) throw new Error('第一天没有牌');
    if (S0.cards.length > 3) throw new Error('手牌超过 3 张');

    S0.cards.forEach(c => { if (!c.haveIds.length) throw new Error('出现了做不了的牌: ' + c.r.name); });

    let guard = 0;
    while (!T.S.over && guard++ < 30){
      const c = T.S.cards.find(x => x.haveIds.length > 0);
      if (c) T.cook(c, 0); else T.advance();
    }
    const S1 = T.S;
    console.log('结束天数', S1.day, '得分', S1.score, '最高连击', S1.maxCombo, '烂掉', S1.spoiledCount);
    console.log('结算面板:', document.querySelector('#overRank').textContent,
      document.querySelector('#overScore').textContent,
      document.querySelector('#overClear').textContent);
    if (!S1.over) throw new Error('一直没结束');
    if (S1.score <= 0) throw new Error('得分没有增长');
    if (S1.day > 8) throw new Error('天数超过 7 天');

    T.restart();
    const S2 = T.S;
    if (S2.day !== 1 || S2.score !== 0 || S2.stock.filter(s=>s.used).length !== 0) throw new Error('重开没有复位');
    console.log('重开后 天数=' + S2.day + ' 得分=' + S2.score + ' 手牌=' + S2.cards.length);
  `);
} catch (e) { fail.push('B 脚本执行'); console.log('  FAIL 执行异常:', e.message); }

console.log('\n' + (fail.length ? '有失败: ' + fail.join(', ') : '全部跑通'));
process.exit(fail.length ? 1 : 0);
}
main();
