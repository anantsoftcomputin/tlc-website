import {it,vi} from 'vitest';
import {writeFileSync} from 'node:fs';
vi.mock('server-only',()=>({}));
vi.mock('@/lib/ai/journey-model',()=>({modelConfiguration:()=>undefined,generateModelResponse:vi.fn()}));
vi.mock('@/lib/ai/tlc-model',()=>({modelConfiguration:()=>undefined,generateModelResponse:vi.fn()}));
vi.mock('@/lib/public-content',async()=>{const data=await import('@/lib/data');return {getPublicContent:async()=>({...data,hotels:[]})}});
vi.mock('@/lib/firebase/admin',()=>({isFirebaseAdminConfigured:false}));
import {answerConcierge} from '@/lib/ai/concierge-engine';
import {planJourney} from '@/lib/ai/journey-engine';
import {planningDestinations} from '@/lib/travel/planning-destinations';
import {destinations,trips} from '@/lib/data';
import {travelConversation} from '@/lib/travel/travel-conversation';
it('records actual deterministic behavior for study',async()=>{
 const catalogue=planningDestinations(destinations,trips);
 const messages=[
  'Plan a relaxed trip to Bali for 2 adults for 6 days from Mumbai, budget INR 180000, include flights',
  'Plan a trip to Ooty for 2 adults on 28 December 2026 until 5 January 2027, budget INR 90000',
  'Plan a trip to Kyoto for 2 adults for 7 days, budget INR 250000',
 ];
 const cases=[];
 for(const message of messages){
  const chat=await answerConcierge({message,sessionId:'audit-session',history:[],page:'/'} as never);
  const planner=await planJourney(message,catalogue);
  cases.push({message,chat:{message:chat.message,followUpQuestions:chat.followUpQuestions,cards:chat.cards.map(x=>x.title)},planner:{message:planner.message,question:planner.question,brief:planner.plan?.brief,days:planner.plan?.days.length}});
 }
 const switched='I want Bali. Bali could suit your holiday. Actually change this to Goa instead.';
 const constraints=travelConversation([{role:'user',content:'Plan a trip to Bali'},{role:'assistant',content:'Bali could suit your holiday.'},{role:'user',content:'Actually change this to Goa instead.'}],catalogue).brief;
 writeFileSync(new URL('./behavior-comparison.json',import.meta.url),JSON.stringify({mode:'Models disabled; checked-in catalogue; no Places or supplier calls',cases,switchConstraints:constraints},null,2));
});
