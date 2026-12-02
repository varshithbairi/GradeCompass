// Workspace tools, in tab order. To add a tool, create a module with the same
// shape and list it here:
//   id, label            tab id and title
//   mount(panel, ctx)    build the UI inside `panel`; ctx = {record, estimates, changed(), reportChanged()}
//   refresh()            redraw results after any change
//   reportExtras()       HTML sections to add to the report ([] for none)
//   badge()  (optional)  short text shown next to the tab title
import {conversionTool} from './conversion.js';
import {estimatesTool} from './estimates.js';
import {plannerTool} from './planner.js';

export const TOOLS = [estimatesTool, plannerTool, conversionTool];
