export function readRecapFields(raw?: string) {
  let fields:Record<string,unknown>={};
  try {const parsed=JSON.parse(raw || "{}");if(parsed && typeof parsed==="object")fields=parsed;} catch { /* Old drafts may only have a transcript. */ }
  return {preferences:Array.isArray(fields.memberPreferences)?fields.memberPreferences.filter((v):v is string=>typeof v==="string" && !!v.trim()):[],nextAction:typeof fields.nextAction==="string"?fields.nextAction:"",time:typeof fields.rawTimePhrase==="string"?fields.rawTimePhrase:""};
}
