// Workspace tools, in tab order. To add a tool, create a module with the same
// shape and list it here:
//   id, label            tab id and title
//   mount(panel, ctx)    build the UI inside `panel`; ctx = {record, estimates, changed(), reportChanged(), hideTool(id)}
//   refresh()            redraw results after any change
//   reportExtras()       HTML sections to add to the report ([] for none)
//   badge()  (optional)  short text shown next to the tab title
//   available(record)    (optional) false hides the tab for this student
//   restoreLink(record)  (optional) {label, run()} for a top-bar link that brings a hidden tab back
import {conversionTool} from './conversion.js';
import {esBucketsTool} from './es-buckets.js';
import {estimatesTool} from './estimates.js';
import {plannerTool} from './planner.js';

export const TOOLS = [estimatesTool, plannerTool, conversionTool, esBucketsTool];
