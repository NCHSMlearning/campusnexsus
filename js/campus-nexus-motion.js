/* Campus Nexus motion: non-blocking reveal effects with stable first paint. */
(function(){
 'use strict';
 var reduce=window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches;
 if(reduce)return;
 function init(){
  var candidates=document.querySelectorAll('main section,body>section,.section,.solution-grid>.solution,.grid>.card,.case-card,.partner-card,.pricing-card,.faq-item,.booking-panel,.form-card,.info');
  if(!candidates.length)return;
  document.documentElement.classList.add('cn-motion-ready');
  var observer=('IntersectionObserver' in window)?new IntersectionObserver(function(entries){
   entries.forEach(function(entry){if(entry.isIntersecting){entry.target.classList.add('cn-in-view');observer.unobserve(entry.target);}});
  },{threshold:.08,rootMargin:'0px 0px 80px 0px'}):null;
  candidates.forEach(function(el,index){
   if(el.closest('header')||el.matches('header,nav,footer'))return;
   /* Never hide or animate the above-the-fold hero: prevents LCP/CLS regression. */
   if(el.matches('.hero')||el.querySelector('.hero-grid')){el.classList.add('cn-in-view');return;}
   el.setAttribute('data-cn-reveal','');
   if(el.matches('.solution-grid>.solution,.grid>.card,.faq-item'))el.style.setProperty('--cn-delay',Math.min(index%3,2)*45+'ms');
   if(observer)observer.observe(el);else el.classList.add('cn-in-view');
  });
  if(observer){
   window.addEventListener('pageshow',function(){
    document.querySelectorAll('[data-cn-reveal]').forEach(function(el){
     if(el.getBoundingClientRect().top<window.innerHeight*.92)el.classList.add('cn-in-view');
    });
   },{once:true});
  }
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});
 else init();
})();