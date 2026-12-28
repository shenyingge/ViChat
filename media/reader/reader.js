'use strict';
(() => {
  const vscode=acquireVsCodeApi();
  const article=document.querySelector('article');
  function load(event){
    if(event.data?.type!=='document')return;
    window.removeEventListener('message',load);
    const {content,html}=event.data;
    if(html){
      const safe=DOMPurify.sanitize(content,{WHOLE_DOCUMENT:true,RETURN_DOM:true,USE_PROFILES:{html:true},
        FORBID_TAGS:['script','link','meta','base','iframe','embed','object','form','input','textarea','button','select','audio','video','source','template','noscript'],
        FORBID_ATTR:['target','srcset','download','ping','action','formaction','contenteditable','autofocus','tabindex','is'],ALLOW_DATA_ATTR:false});
      const body=safe.querySelector('body')||safe;
      const styles=[...safe.querySelectorAll('head style')];
      for(const el of safe.querySelectorAll('[src]'))if(!/^data:image\/(?:png|gif|jpeg|webp);base64,/i.test(el.getAttribute('src')))el.removeAttribute('src');
      for(const el of safe.querySelectorAll('a[href]')){
        const value=el.getAttribute('href').trim();
        if(!value||/[\u0000-\u001f]/.test(value)||/^\/\//.test(value)||(/^[a-z][\w+.-]*:/i.test(value)&&!/^https?:\/\//i.test(value)))el.removeAttribute('href');
      }
      article.replaceChildren(...styles,...body.childNodes);
      for(const h of article.querySelectorAll('h1,h2,h3,h4,h5,h6'))if(!h.id)h.id=h.textContent.trim().toLowerCase().replace(/\s+/g,'-');
    }else{
      const pre=document.createElement('pre');pre.textContent=content;pre.style.whiteSpace='pre-wrap';article.replaceChildren(pre);
    }
  }
  window.addEventListener('message',load);
  window.addEventListener('click',event=>{
    const link=event.target.closest?.('a[href]');
    if(!link)return;
    const href=link.getAttribute('href').trim();
    if(href.startsWith('#')||/^https?:\/\//i.test(href))return;
    event.preventDefault();event.stopImmediatePropagation();
    if(!/^(?:[a-z][\w+.-]*:|\/\/)/i.test(href))vscode.postMessage({type:'file',href});
  },true);
  vscode.postMessage({type:'ready'});
})();
