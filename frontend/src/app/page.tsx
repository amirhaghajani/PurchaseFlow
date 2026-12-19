import {getHealth} from '@/lib/api';
import { Suspense } from 'react';

async function BackendHelth(){
  try{
    const res = await getHealth();
    return <p>Backend status: {res.status}</p>

  }catch(err){
    const message = err instanceof Error ? err.message : 'Unknown error';
    return <p>Backend Unavailable {message}</p>
  }
}

export default async function HOME(){

  return(
    <main>
      <h1>Purchase Flow</h1>
      <h2>Backend Connection</h2>
      <Suspense fallback={<p>Checking backend connection ... </p>}>
        <BackendHelth/>
      </Suspense>
    </main>
  );
}