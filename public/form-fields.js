// Cent-precision numeric fields keep empty values and show two decimal places after entry.
document.addEventListener('focusout',event=>{
 const input=event.target;
 if(!input.matches?.('input[type="number"][step=".01"],input[type="number"][step="0.01"]')||
    !input.value||!input.validity.valid||!Number.isFinite(input.valueAsNumber))return;
 input.value=input.valueAsNumber.toFixed(2);
});
