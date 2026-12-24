// Where galleryinfo.ir lists its events, and how to read the answer. The site moved this address
// from /AjaxCalls.asmx/GetMoreEvents to /API/GetMoreEvents (noticed 3 Dey 1405).
const EVENTS_PATH = '/API/GetMoreEvents';

/** The answer is an array (today), a JSON string of one, or the old {d: [...]}. Anything else is an error. */
function parseEvents(text) {
  let data = JSON.parse(text);
  if (data && !Array.isArray(data) && data.d !== undefined) data = data.d;
  if (typeof data === 'string') data = JSON.parse(data);
  if (!Array.isArray(data)) throw new Error('not an event list');
  return data;
}

module.exports = { EVENTS_PATH, parseEvents };
