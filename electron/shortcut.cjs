'use strict';
// In-app quick launcher shortcut (not a globally registered keyboard hook).
function quickShortcut(input){
  return input?.type==='keyDown'&&(input.control||input.meta)&&input.shift&&!input.alt&&(input.code==='KeyK'||String(input.key).toLowerCase()==='k');
}
module.exports={quickShortcut};
