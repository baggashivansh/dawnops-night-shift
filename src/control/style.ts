export const style = `
*{box-sizing:border-box}
body{margin:auto;max-width:1440px;padding:0 3% 40px;background:#080e16;color:#edf3fc;font:15px/1.45 system-ui,sans-serif;overflow-wrap:anywhere}
header,.line,.strip{display:flex;align-items:center;gap:14px;flex-wrap:wrap}
header{padding:18px 0;border-bottom:1px solid #293444;font-weight:600}
header b,h2,a,summary{color:#6fe5d1}
header b{letter-spacing:.16em;border-left:5px solid;padding-left:10px}
header code{margin-left:auto}
code,small,time,footer,p,ul,.meta{color:#afbed2;font-size:13px}
code,pre,.strip,.badge{font-family:ui-monospace,monospace;font-variant-numeric:tabular-nums}
.good{color:#6ce6be}.bad{color:#ff8994}.warn{color:#ffca72}.cool{color:#9dc4ff}
.badge{display:inline-block;width:fit-content;background:#0a111a;font-size:12px;letter-spacing:.04em;border:1px solid currentColor;border-radius:5px;padding:3px 8px}
section{margin:14px 0;padding:18px 22px;background:#101a27;border:1px solid #293b50;border-radius:10px;min-width:0}
.banner{border-left:4px solid currentColor;background:#101925}
h1,h2,h3,p,ul,pre{margin:0}
h1{font-size:clamp(28px,3vw,44px);letter-spacing:-.035em;line-height:1.15}
.headline{color:#f2f6ff;font-size:24px;margin:4px 0 12px}
.strip{color:#d8e6f7;font-size:14px;justify-content:space-between;border-top:1px solid #334256;padding:10px 0 6px}
h2{font-size:13px;letter-spacing:.11em;text-transform:uppercase}
h3{font-size:20px;letter-spacing:-.02em;margin:4px 0}
p,details,pre,table{margin:10px 0}
.overview{display:grid;grid-template-columns:1fr 2.6fr;gap:14px}
.overview section{margin:0}
ul{padding-left:16px}
li code{display:block;color:#fff}
ol{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));list-style:none;padding:0;margin:24px 0 0}
ol li{position:relative;border-top:2px solid #374961;padding:16px 5px 0 0;font-size:12px}
ol li:before{content:'';position:absolute;top:-6px;left:0;width:10px;height:10px;background:currentColor;border-radius:50%}
ol b{display:block;min-height:3em;font-size:clamp(10px,.82vw,12px)}
ol small{display:block;font-size:11px}
.trust{border-color:#417b85;border-top:3px solid #6ce6be;background:#11212d}
.trust h3,.bad:is(h3){font-size:25px}
.trust .line{margin-bottom:8px}
.check{border-top:1px solid #304253;display:grid;grid-template-columns:23% 130px 1fr;gap:10px;align-items:center;padding:7px 0;font-weight:600}
.check small{font-weight:400}
.trust+p{text-align:center;color:#cfdae9}
summary,button{cursor:pointer;font-weight:700}
pre{background:#080f19;padding:16px;overflow:auto;white-space:pre-wrap}
table{border-collapse:collapse;text-align:left;width:100%;font-size:13px}
th,td{padding:6px;border-bottom:1px solid #293b50}
th{color:#baccde;width:24%}
button{padding:12px 18px;color:#08111d;background:#6ce6be;border:0;border-radius:5px}
form+form button{background:#ff8994}
button:disabled{background:#344457;color:#bfcbdb;cursor:not-allowed}
a:hover,summary:hover{color:white}
:focus-visible{outline:3px solid #ffca72;outline-offset:4px}
@media(max-width:1150px){.overview{grid-template-columns:1fr}.overview ul{display:flex;gap:30px}.strip{display:grid;grid-template-columns:1fr 1fr;gap:6px}.check{grid-template-columns:25% 116px 1fr}}
@media(max-width:800px){body{padding:0 2%}section{padding:14px}.overview ul{display:block}ol{grid-template-columns:repeat(4,1fr);row-gap:20px}.check{font-size:14px}header code{margin-left:0}.strip{font-size:13px}td code{word-break:break-all}}
@media(max-width:580px){.strip,.check{grid-template-columns:1fr}ol{grid-template-columns:repeat(2,1fr)}details{overflow:auto}}
@media(prefers-reduced-motion:no-preference){
.active:before{animation:pulse 2.4s infinite}
@keyframes pulse{50%{box-shadow:0 0 0 6px #ffca7226}}
.check{animation:reveal .35s backwards}
@keyframes reveal{from{opacity:.35}}
.check:nth-child(2){animation-delay:60ms}
.check:nth-child(3){animation-delay:120ms}
.check:nth-child(4){animation-delay:180ms}
.check:nth-child(5){animation-delay:240ms}
.check:nth-child(6){animation-delay:300ms}
.check:nth-child(7){animation-delay:360ms}
.check:nth-child(8){animation-delay:420ms}
}`;
