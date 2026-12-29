'use strict';
const ACCELERATOR='CommandOrControl+Shift+Space';
const OVERLAY_KEYS=Object.freeze([ACCELERATOR,'CommandOrControl+Alt+Space','CommandOrControl+Shift+F12']);
const validOverlayKey=key=>OVERLAY_KEYS.includes(key);
function overlayBounds(area){
  const width=Math.min(1120,area.width),height=Math.min(760,area.height);
  return {x:Math.round(area.x+(area.width-width)/2),y:Math.round(area.y+(area.height-height)/2),width,height};
}
module.exports={ACCELERATOR,OVERLAY_KEYS,validOverlayKey,overlayBounds};
