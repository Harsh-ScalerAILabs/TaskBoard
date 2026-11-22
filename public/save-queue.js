// Every operation runs even if an earlier one failed. Callers retain their own
// result, while the queue tail always settles successfully for the next item.
export function createSaveQueue() {
  let tail=Promise.resolve();
  return operation=>{
    const result=tail.then(operation);
    tail=result.catch(()=>{});
    return result;
  };
}
export function clearSavedDrafts(drafts,cells) {
  for(const cell of cells){
    const key=`${cell.memberId}:${cell.day}`;
    if(drafts.get(key)===cell.value)drafts.delete(key);
  }
}
