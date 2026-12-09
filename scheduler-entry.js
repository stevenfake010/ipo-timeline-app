(() => {
  const form=document.getElementById('entry-form'), name=document.getElementById('entry-name'), number=document.getElementById('entry-number');
  const key='ipo-workspace-entry-v1';
  const open=()=>document.body.classList.remove('await-entry');
  try { if(sessionStorage.getItem(key)==='yes') open(); } catch {}
  for(const input of [name,number]) input.addEventListener('input',()=>input.setCustomValidity(''));
  form.addEventListener('submit',event=>{
    event.preventDefault();
    for(const input of [name,number]){
      if(!input.value.trim()){input.setCustomValidity('请填写此项，不能仅输入空格。');input.reportValidity();return;}
    }
    try {sessionStorage.setItem(key,'yes');} catch {}
    form.reset();open();document.getElementById('presentation').focus();
  });
})();
