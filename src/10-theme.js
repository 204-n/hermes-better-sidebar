// ---------------------------------------------------------------------------
// 主题样式（注入一次 <style>，ctx.onDispose 清理）。只用 var(--ui-*) 变量。
// ---------------------------------------------------------------------------

const CSS = `
.hbs{display:flex;flex-direction:column;height:100%;min-height:0;font-size:12.5px;line-height:1.45;color:var(--ui-text-primary);font-family:inherit}
.hbs-bar{display:flex;align-items:center;gap:2px;padding:4px 6px;border-bottom:1px solid var(--ui-stroke-tertiary);flex:0 0 auto;flex-wrap:wrap}
.hbs-tab{display:inline-flex;align-items:center;gap:4px;height:26px;padding:0 8px;border:0;border-radius:6px;background:transparent;color:var(--ui-text-secondary);font:inherit;font-size:12px;white-space:nowrap;cursor:pointer;flex:0 0 auto}
.hbs-tab:hover{background:var(--ui-row-hover-background,var(--ui-bg-tertiary));color:var(--ui-text-primary)}
.hbs-tab[aria-selected="true"]{background:var(--ui-row-active-background,var(--ui-bg-tertiary));color:var(--ui-text-primary);font-weight:600}
.hbs-tab .codicon{font-size:13px}
.hbs-grow{flex:1 1 auto}
.hbs-body{flex:1 1 auto;min-height:0;display:flex;flex-direction:column}
.hbs-pane{flex:1 1 auto;min-height:0;display:flex;flex-direction:column}
.hbs-pane[hidden]{display:none}
.hbs-scroll{flex:1 1 auto;min-height:0;overflow:auto;padding:8px;display:flex;flex-direction:column;gap:10px}
.hbs-note{color:var(--ui-text-tertiary);font-size:11.5px}
.hbs-err{color:var(--ui-red);font-size:11.5px;white-space:pre-wrap;word-break:break-word}
.hbs-ok{color:var(--ui-green)}
.hbs-btn{display:inline-flex;align-items:center;justify-content:center;gap:4px;min-height:24px;padding:2px 8px;border:1px solid var(--ui-stroke-secondary,var(--ui-stroke-tertiary));border-radius:6px;background:transparent;color:var(--ui-text-primary);font:inherit;font-size:11.5px;cursor:pointer;white-space:nowrap}
.hbs-btn:hover{background:var(--ui-row-hover-background,var(--ui-bg-tertiary))}
.hbs-btn[disabled]{opacity:.5;cursor:default}
.hbs-btn-accent{border-color:transparent;background:var(--ui-accent);color:var(--ui-base,var(--ui-text-primary));font-weight:600}
.hbs-btn-accent:hover{filter:brightness(1.05)}
.hbs-btn-ghost{border-color:transparent;background:transparent;color:var(--ui-text-secondary)}
.hbs-btn-ghost:hover{background:var(--ui-row-hover-background,var(--ui-bg-tertiary));color:var(--ui-text-primary)}
.hbs-btn-danger{border-color:transparent;background:transparent;color:var(--ui-text-tertiary)}
.hbs-btn-danger:hover{color:var(--ui-red);background:var(--ui-row-hover-background,var(--ui-bg-tertiary))}
.hbs-iconbtn{display:inline-flex;align-items:center;justify-content:center;width:24px;height:24px;border:0;border-radius:6px;background:transparent;color:var(--ui-text-secondary);cursor:pointer;flex:0 0 auto}
.hbs-iconbtn:hover{background:var(--ui-row-hover-background,var(--ui-bg-tertiary));color:var(--ui-text-primary)}
.hbs-iconbtn .codicon{font-size:14px}
.hbs-input{flex:1 1 auto;min-width:0;height:26px;padding:2px 8px;border:1px solid var(--ui-stroke-tertiary);border-radius:6px;background:var(--ui-bg-editor,transparent);color:var(--ui-text-primary);font:inherit;font-size:12px;outline:none}
.hbs-input:focus{border-color:var(--ui-accent)}
.hbs-area{width:100%;min-height:60px;max-height:180px;resize:vertical;padding:6px 8px;border:1px solid var(--ui-stroke-tertiary);border-radius:6px;background:var(--ui-bg-editor,transparent);color:var(--ui-text-primary);font:inherit;font-size:12px;outline:none}
.hbs-area:focus{border-color:var(--ui-accent)}
.hbs-rowbar{display:flex;align-items:center;gap:6px;flex:0 0 auto}
.hbs-chip{display:inline-flex;align-items:center;gap:4px;padding:1px 6px;border-radius:999px;font-size:10.5px;line-height:16px;background:var(--ui-bg-tertiary);color:var(--ui-text-secondary);white-space:nowrap}
.hbs-chip-accent{background:color-mix(in srgb, var(--ui-accent) 16%, transparent);color:var(--ui-accent)}
.hbs-chip-green{background:color-mix(in srgb, var(--ui-green) 16%, transparent);color:var(--ui-green)}
.hbs-chip-yellow{background:color-mix(in srgb, var(--ui-yellow) 18%, transparent);color:var(--ui-yellow)}
.hbs-chip-red{background:color-mix(in srgb, var(--ui-red) 16%, transparent);color:var(--ui-red)}
/* start */
.hbs-start{padding:10px;display:flex;flex-direction:column;gap:10px;overflow:auto;flex:1 1 auto;min-height:0}
.hbs-start-head{display:flex;flex-direction:column;gap:2px}
.hbs-start-title{font-weight:600;font-size:13px}
.hbs-start-sub{color:var(--ui-text-tertiary);font-size:11px;word-break:break-all}
.hbs-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:8px}
.hbs-card{display:flex;flex-direction:column;text-align:left;gap:6px;padding:10px;border:1px solid var(--ui-stroke-tertiary);border-radius:10px;background:var(--ui-bg-card,var(--ui-bg-elevated,transparent));color:var(--ui-text-primary);cursor:pointer;font:inherit;font-size:12px;min-height:88px}
.hbs-card:hover{border-color:var(--ui-accent);background:var(--ui-bg-elevated,var(--ui-row-hover-background))}
.hbs-card-ico{width:26px;height:26px;border-radius:7px;display:flex;align-items:center;justify-content:center;background:color-mix(in srgb, var(--ui-accent) 14%, transparent);color:var(--ui-accent)}
.hbs-card-ico .codicon{font-size:15px}
.hbs-card-title{font-weight:600;font-size:12.5px}
.hbs-card-desc{color:var(--ui-text-tertiary);font-size:11px;line-height:1.45}
.hbs-card-dashed{border-style:dashed}
/* files */
.hbs-files{display:flex;flex-direction:column;flex:1 1 auto;min-height:0}
.hbs-tree{flex:1 1 auto;min-height:80px;overflow:auto;padding:4px 4px 8px}
.hbs-row{display:flex;align-items:center;gap:4px;width:100%;height:23px;padding:0 6px;border:0;border-radius:5px;background:transparent;color:var(--ui-text-secondary);font:inherit;font-size:12px;text-align:left;cursor:pointer;white-space:nowrap;overflow:hidden}
.hbs-row:hover{background:var(--ui-row-hover-background,var(--ui-bg-tertiary));color:var(--ui-text-primary)}
.hbs-row[aria-selected="true"]{background:var(--ui-row-active-background,var(--ui-bg-tertiary));color:var(--ui-text-primary)}
.hbs-row .codicon{font-size:12px;flex:0 0 auto;opacity:.8}
.hbs-row-name{overflow:hidden;text-overflow:ellipsis}
.hbs-row[data-st="A"] .hbs-row-name,.hbs-row[data-st="S"] .hbs-row-name{color:var(--ui-green)}
.hbs-row[data-st="M"] .hbs-row-name{color:var(--ui-yellow)}
.hbs-row[data-st="C"] .hbs-row-name{color:var(--ui-red)}
.hbs-row[data-st="D"] .hbs-row-name{color:var(--ui-red);text-decoration:line-through}
.hbs-prev{flex:0 0 auto;display:flex;flex-direction:column;min-height:0;border-top:1px solid var(--ui-stroke-tertiary)}
.hbs-prev[data-open="1"]{flex:1 1 55%;min-height:160px}
.hbs-prev-head{display:flex;align-items:center;gap:6px;padding:4px 6px;flex:0 0 auto;border-bottom:1px solid var(--ui-stroke-tertiary);min-width:0}
.hbs-prev-name{font-weight:600;font-size:11.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex:0 1 auto;min-width:0}
.hbs-prev-body{flex:1 1 auto;min-height:0;overflow:auto;padding:6px 8px}
.hbs-pre{margin:0;white-space:pre-wrap;word-break:break-word;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:11px;line-height:1.5;color:var(--ui-text-primary)}
.hbs-editarea{width:100%;height:100%;min-height:120px;box-sizing:border-box;resize:none;border:1px solid var(--ui-stroke-tertiary);border-radius:6px;background:var(--ui-bg-editor,transparent);color:var(--ui-text-primary);font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:11.5px;line-height:1.5;padding:6px}
.hbs-img{max-width:100%;height:auto;border-radius:6px}
/* git */
.hbs-kv{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.hbs-mono{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}
.hbs-grow-wrap{display:flex;flex-direction:column;gap:6px}
.hbs-frow{display:flex;align-items:center;gap:4px;min-height:24px}
.hbs-frow-name{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:11.5px}
.hbs-st{display:inline-flex;align-items:center;justify-content:center;width:16px;height:16px;border-radius:4px;font-size:10px;font-weight:700;flex:0 0 auto;background:var(--ui-bg-tertiary);color:var(--ui-text-secondary)}
.hbs-st[data-s="M"]{background:color-mix(in srgb, var(--ui-yellow) 22%, transparent);color:var(--ui-yellow)}
.hbs-st[data-s="A"]{background:color-mix(in srgb, var(--ui-green) 20%, transparent);color:var(--ui-green)}
.hbs-st[data-s="?"]{background:color-mix(in srgb, var(--ui-green) 20%, transparent);color:var(--ui-green)}
.hbs-st[data-s="D"]{background:color-mix(in srgb, var(--ui-red) 18%, transparent);color:var(--ui-red)}
.hbs-st[data-s="C"]{background:color-mix(in srgb, var(--ui-red) 18%, transparent);color:var(--ui-red)}
.hbs-commit{display:flex;align-items:flex-start;gap:6px;min-height:22px;padding:1px 0}
.hbs-graph{flex:0 0 auto;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:11px;line-height:16px;color:var(--ui-accent);white-space:pre;letter-spacing:2px}
.hbs-hash{flex:0 0 auto;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:10.5px;color:var(--ui-text-tertiary);line-height:16px}
.hbs-cbody{flex:1 1 auto;min-width:0;display:flex;flex-direction:column}
.hbs-csubj{font-size:11.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.hbs-cmeta{font-size:10.5px;color:var(--ui-text-tertiary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
/* terminal */
.hbs-terms{flex:1 1 auto;min-height:0;display:flex;flex-direction:column}
.hbs-termout{flex:1 1 auto;min-height:0;overflow:auto;padding:6px 8px;margin:0;background:var(--ui-terminal-surface-background,var(--ui-bg-editor,transparent));}
.hbs-termline{display:flex;align-items:center;gap:4px;padding:4px 6px;border-top:1px solid var(--ui-stroke-tertiary);flex:0 0 auto}
/* chat */
.hbs-msgs{flex:1 1 auto;min-height:0;overflow:auto;padding:8px;display:flex;flex-direction:column;gap:8px}
.hbs-msg{display:flex;flex-direction:column;gap:2px;max-width:100%}
.hbs-msg-role{font-size:10.5px;color:var(--ui-text-tertiary)}
.hbs-msg[data-role="user"] .hbs-msg-text{padding:6px 8px;border-radius:8px;background:var(--ui-chat-bubble-background,var(--ui-bg-tertiary));white-space:pre-wrap;word-break:break-word}
.hbs-msg[data-role="assistant"] .hbs-msg-text{padding:6px 8px;border-radius:8px;background:var(--ui-bg-card,var(--ui-bg-elevated,transparent));border:1px solid var(--ui-stroke-tertiary);white-space:pre-wrap;word-break:break-word}
.hbs-compose{display:flex;align-items:flex-end;gap:6px;padding:6px;border-top:1px solid var(--ui-stroke-tertiary);flex:0 0 auto}
/* clues / tasks / timeline / diag */
.hbs-item{display:flex;align-items:flex-start;gap:6px;padding:5px 6px;border:1px solid var(--ui-stroke-tertiary);border-radius:8px;min-width:0}
.hbs-item-ico{flex:0 0 auto;width:20px;height:20px;display:flex;align-items:center;justify-content:center;color:var(--ui-accent)}
.hbs-item-body{flex:1 1 auto;min-width:0;display:flex;flex-direction:column;gap:1px}
.hbs-item-title{font-size:11.5px;word-break:break-word}
.hbs-item-sub{font-size:10.5px;color:var(--ui-text-tertiary);word-break:break-word}
.hbs-item-acts{flex:0 0 auto;display:flex;gap:2px}
.hbs-list{display:flex;flex-direction:column;gap:4px}
.hbs-tlrow{display:flex;gap:6px;align-items:flex-start;padding:3px 0}
.hbs-tltime{flex:0 0 auto;width:58px;font-size:10.5px;color:var(--ui-text-tertiary);font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;line-height:16px}
.hbs-tltext{flex:1 1 auto;min-width:0;font-size:11.5px;word-break:break-word}
.hbs-kpis{display:grid;grid-template-columns:repeat(auto-fill,minmax(112px,1fr));gap:6px}
.hbs-kpi{border:1px solid var(--ui-stroke-tertiary);border-radius:8px;padding:6px 8px;display:flex;flex-direction:column;gap:1px;min-width:0}
.hbs-kpi-k{font-size:10.5px;color:var(--ui-text-tertiary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.hbs-kpi-v{font-size:13px;font-weight:600;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;white-space:nowrap}
.hbs-bar-track{height:6px;border-radius:3px;background:var(--ui-bg-tertiary);overflow:hidden}
.hbs-bar-fill{height:100%;border-radius:3px;background:var(--ui-accent)}
/* settings */
.hbs-set{display:flex;flex-direction:column;gap:14px;padding:14px 16px;max-width:720px}
.hbs-set h2{font-size:15px;font-weight:600;margin:0}
.hbs-set h3{font-size:12px;font-weight:600;margin:0 0 6px;color:var(--ui-text-secondary)}
.hbs-set p{margin:0;font-size:12px;color:var(--ui-text-secondary);line-height:1.55}
.hbs-set-row{display:flex;align-items:center;gap:8px;padding:5px 8px;border:1px solid var(--ui-stroke-tertiary);border-radius:8px}
.hbs-set-row[data-hidden="1"]{opacity:.55}
.hbs-set-row-name{flex:1 1 auto;min-width:0;display:flex;align-items:center;gap:6px;font-size:12px}
.hbs-set-row-kind{font-size:10px;color:var(--ui-text-tertiary);border:1px solid var(--ui-stroke-tertiary);border-radius:999px;padding:0 5px}
.hbs-switch{position:relative;width:30px;height:17px;border-radius:999px;border:1px solid var(--ui-stroke-secondary,var(--ui-stroke-tertiary));background:var(--ui-bg-tertiary);cursor:pointer;flex:0 0 auto;padding:0}
.hbs-switch::after{content:"";position:absolute;top:2px;left:2px;width:11px;height:11px;border-radius:50%;background:var(--ui-text-tertiary);transition:transform .12s ease,background .12s ease}
.hbs-switch[aria-checked="true"]{background:var(--ui-accent);border-color:transparent}
.hbs-switch[aria-checked="true"]::after{transform:translateX(13px);background:var(--ui-base,var(--ui-text-primary))}
.hbs-sb{display:inline-flex;align-items:center;gap:4px;padding:0 6px;font-size:11px;color:var(--ui-text-tertiary);background:transparent;border:0;cursor:pointer}
.hbs-sb:hover{color:var(--ui-text-primary)}
`
