import { createFileRoute } from "@tanstack/react-router";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Content-Type": "application/javascript; charset=utf-8",
  "Cache-Control": "public, max-age=300",
};

export const Route = createFileRoute("/widget.js")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const url = new URL(request.url);
        const origin = `${url.protocol}//${url.host}`;
        const script = `(function(){
  try {
    var s = document.currentScript || (function(){ var ss=document.getElementsByTagName('script'); return ss[ss.length-1]; })();
    var botId = s && s.getAttribute('data-bot-id');
    if (!botId) { console.error('[Helio] data-bot-id missing'); return; }
    var existing = document.getElementById('helio-widget-iframe-' + botId);
    if (existing) return;
    var iframe = document.createElement('iframe');
    iframe.id = 'helio-widget-iframe-' + botId;
    iframe.src = '${origin}/embed/' + botId;
    iframe.title = 'Asistente de chat';
    iframe.allow = 'clipboard-write';
    iframe.style.cssText = 'position:fixed;bottom:0;right:0;width:100px;height:100px;border:0;background:transparent;z-index:2147483647;color-scheme:normal;';
    document.body.appendChild(iframe);
    window.addEventListener('message', function(e){
      if (!e.data || e.data.source !== 'helio-widget' || e.data.botId !== botId) return;
      if (e.data.type === 'resize') {
        iframe.style.width = e.data.width + 'px';
        iframe.style.height = e.data.height + 'px';
      }
    });
  } catch(err){ console.error('[Helio] widget loader error', err); }
})();`;
        return new Response(script, { status: 200, headers: cors });
      },
    },
  },
});
