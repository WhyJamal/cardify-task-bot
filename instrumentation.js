export async function register(){
  if(process.env.NEXT_RUNTIME==='nodejs'){
    const {remind}=await import('./lib/core.js');
    setInterval(()=>remind().catch(console.error),60000);
  }
}
