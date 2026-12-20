/* Shared state for authenticated requests and remaining classic feature adapters. */
let selectedOwner='',ownerScopeVersion=0,scopeOwners=[],signedInUser=null,defaultOwnerView='me';
const activeOwnerName=()=>selectedOwner==='__joint__'?'Joint':selectedOwner==='__unassigned__'?'':selectedOwner;
const ownerScopeLabel=()=>scopeOwners.find(o=>o.value===selectedOwner)?.label||'Everyone';
const initOwnerScope=()=>ownerLifecycle.initialize();
const setOwnerScope=(owner,options)=>ownerLifecycle.change(owner,options);
const refreshOwnerChoices=()=>ownerLifecycle.refreshChoices();
