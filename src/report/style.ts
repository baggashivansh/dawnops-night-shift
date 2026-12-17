export const style = `
*{box-sizing:border-box}
body{margin:auto;max-width:1440px;padding:0 3% 36px;background:#0a1017;color:#dbe5ee;font:15px/1.55 system-ui,sans-serif;overflow-wrap:anywhere}
header,.banner{display:flex;align-items:center;gap:18px;flex-wrap:wrap}
header,footer{padding:20px 0;color:#acbfce;font-size:14px}
header{border-bottom:1px solid #304050}
header code,.banner p{margin-left:auto}
b,h2{color:#6de4d5;letter-spacing:.12em}
main{display:grid;grid-template-columns:repeat(12,minmax(0,1fr));gap:14px}
section{grid-column:span 4;background:#111c27;border:1px solid #2b3b4a;border-radius:9px;padding:20px;min-width:0}
.wide{grid-column:span 8}.full{grid-column:1/-1}
.banner{border-left:4px solid #6de4d5;background:#13232e}
.headline{font-size:24px;color:#c7d8e7;margin:16px 0 0}
.meta{color:#93a8ba}
.blocked{border-left-color:#ff7984;background:#311c26}
.blocked p{color:#ffb8bb}
.glance{flex-basis:100%;display:flex;flex-wrap:wrap;gap:6px 20px;border-top:1px solid #475462;padding-top:12px;font-variant-numeric:tabular-nums}
.glance h2{margin:0;flex-basis:100%}
h1{margin:0;font-size:clamp(24px,3vw,40px);letter-spacing:-.03em}
h2{margin:0 0 15px;font-size:13px;text-transform:uppercase}
h3{margin:14px 0 4px;font-size:17px}p{margin:10px 0;color:#bdd0df}
strong{display:inline-block;padding:2px 8px;font-size:12px;border-radius:4px;letter-spacing:.04em}
.good,.add{background:#10352f;color:#97f2c3}.bad,.remove{background:#411f2a;color:#ffb8bb}.warn{background:#403018;color:#ffda8f}
code,pre,time{font:13px/1.7 ui-monospace,Menlo,Consolas,monospace;color:#b4cedf}
pre{margin:0;overflow:auto;background:#09121a;padding:14px}pre span{display:inline-block;min-width:100%}
table{border-collapse:collapse;width:100%;font-size:14px;font-variant-numeric:tabular-nums}
th,td{text-align:right;border-top:1px solid #324657;padding:8px 4px}th:first-child{text-align:left;font-weight:500;width:52%}
ol,ul{padding:0;margin:0;list-style:none}li{padding:5px 0}ol li{border-left:2px solid #417771;padding-left:14px}
ol code{display:inline-block;width:84px;color:#6de4d5}time{float:right}
button{background:#23303e;color:#b0c0ce;border:1px dashed #8297aa;border-radius:5px;padding:8px 24px;cursor:not-allowed}
dl{display:grid;grid-template-columns:180px 1fr}dd{margin:0}
@media(max-width:1050px){section{grid-column:span 6}.wide{grid-column:1/-1}time{float:none}}
@media(max-width:700px){section{grid-column:1/-1}header code,.banner p{margin:0}dl{display:block}}
`;
