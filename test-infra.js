/* 极简 DOM 桩：足够让两个原型页面的脚本跑起来，验证逻辑 */
(function(){
  function El(tag){
    var self = {
      tagName: (tag||'div').toUpperCase(),
      children: [],
      _cls: null,
      _html: '',
      _t: '',
      value: '',
      disabled: false,
      dataset: {},
      style: {},
      className: '',
      appendChild: function(c){ this.children.push(c); return c; },
      addEventListener: function(){},
      scrollIntoView: function(){},
      querySelector: function(){ return null; },
      querySelectorAll: function(){ return []; },
      get innerHTML(){ return this._html; },
      set innerHTML(v){ this._html = String(v); this.children = []; },
      get textContent(){ return this._t; },
      set textContent(v){ this._t = String(v); }
    };
    var cls = new Set();
    self.classList = {
      add: function(c){ cls.add(c); },
      remove: function(c){ cls.delete(c); },
      toggle: function(c, force){
        var on = force === undefined ? !cls.has(c) : !!force;
        on ? cls.add(c) : cls.delete(c);
        return on;
      },
      contains: function(c){ return cls.has(c); }
    };
    return self;
  }

  var cache = {};
  var q = function(sel){
    if (!cache[sel]) cache[sel] = El('div');
    return cache[sel];
  };

  var doc = {
    querySelector: q,
    querySelectorAll: function(){ return []; },
    createElement: function(t){ return El(t); },
    addEventListener: function(){}
  };

  var store = {};
  var win = {
    document: doc,
    alert: function(){},
    confirm: function(){ return true; },
    navigator: { clipboard: { writeText: function(){ return Promise.resolve(); } } },
    localStorage: {
      getItem: function(k){ return k in store ? store[k] : null; },
      setItem: function(k,v){ store[k] = String(v); }
    },
    requestAnimationFrame: function(){},
    setTimeout: function(fn){ if (typeof fn === 'function') fn(); return 0; },
    clearTimeout: function(){},
    Math: Math, Set: Set, Map: Map, Object: Object, Array: Array, JSON: JSON,
    String: String, Number: Number, Promise: Promise,
    __TEST__: true,
    __els: cache
  };
  win.window = win;

  module.exports = { makeWindow: function(){ return win; }, els: cache, El: El };
})();
