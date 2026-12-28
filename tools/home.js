/* 圖像首頁（每個遊戲都一樣，由 tools/home.mjs 放進來，要改請改 tools/home.js）：把設定和玩法說明收進「爸媽」 */
{
  const home=document.getElementById('home'),book=home.querySelector('.book'),btm=document.createElement('div'),btn=document.createElement('button'),pg=document.createElement('div');
  btm.className='btm';book.before(btm);
  btn.className='pgBtn';btn.id='pgBtn';btn.setAttribute('aria-label','給爸媽的設定和玩法說明');
  btn.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" fill-rule="evenodd" d="M10 2h4l.6 2.700 1.700 .7 2.400-1.500 2.800 2.800-1.500 2.400 .7 1.700 2.700 .6v4l-2.700 .6-.7 1.700 1.500 2.400-2.800 2.800-2.400-1.500-1.700 .7L14 24h-4l-.6-2.700-1.700-.7-2.400 1.500-2.800-2.800L4 16.900l-.7-1.700L.6 14.600v-4l2.700-.6L4 8.300 2.500 5.900l2.800-2.800 2.400 1.500 1.700-.7zM12 8.700a4 4 0 1 0 0 8 4 4 0 0 0 0-8z" transform="translate(.9 -.4) scale(.92)"/></svg>爸媽';
  btm.append(book,btn);
  pg.className='pg';pg.id='pg';pg.hidden=true;pg.innerHTML='<div role="dialog" aria-label="給爸媽"><button class="x" aria-label="關閉"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5l14 14M19 5L5 19" stroke="currentColor" stroke-width="4" stroke-linecap="round"/></svg></button><h2>給爸媽</h2></div>';
  const box=pg.firstChild,ul=document.createElement('ul');
  for(const s of ['.tip','.opts','.set']){const e=home.querySelector(':scope>'+s);if(e){if(s==='.set')box.append(ul);box.append(e)}}
  home.after(pg);
  const close=()=>{pg.hidden=true};
  btn.onclick=()=>{ // 等級的年齡和內容，首頁上只有圖，文字寫在這裡
    ul.innerHTML='';
    for(const l of home.querySelectorAll('.lv')){const li=document.createElement('li');li.textContent=[...l.querySelectorAll('b,span,small,em')].map(x=>x.textContent).join('　');ul.append(li)}
    pg.hidden=false;
  };
  pg.onclick=e=>{if(e.target===pg||e.target.closest('.x'))close()};
  addEventListener('pageshow',close);
}
