// @vitest-environment jsdom
import React from "react";
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useQuery } from "@tanstack/react-query";
import { Providers } from "@/app/providers";
import { api } from "@/infrastructure/api/client";
import { RelatedDocuments } from "@/components/RelatedDocuments";
let counter=0;
function Example() {
 const q=useQuery({queryKey:["unrelated-page"],queryFn:()=>Promise.resolve(++counter)});
 return <><span>نسخه {q.data}</span><button onClick={()=>void api.patch("/tasks/task1",{status:"done"})}>ذخیره</button></>;
}
afterEach(()=>{cleanup();vi.unstubAllGlobals();counter=0;});
it("refreshes dependent cached pages after a successful business change",async()=>{
 vi.stubGlobal("fetch",vi.fn().mockResolvedValue(new Response(JSON.stringify({success:true,data:{}}),{status:200})));
 render(<Providers><Example/></Providers>);
 await screen.findByText("نسخه 1");await userEvent.click(screen.getByRole("button",{name:"ذخیره"}));await screen.findByText("نسخه 2");
});
it("does not refresh cached views for a failed write",async()=>{
 vi.stubGlobal("fetch",vi.fn().mockResolvedValue(new Response(JSON.stringify({success:false,error:{code:"FAIL",message:"خطا"}}),{status:409})));
 let events=0;const listener=()=>events++;window.addEventListener("demo:data-changed",listener);
 await expect(api.patch("/tasks/task1",{status:"done"})).rejects.toThrow("خطا");
 expect(events).toBe(0);window.removeEventListener("demo:data-changed",listener);
});
it("renders exact links and expands additional documents",async()=>{
 const items=Array.from({length:12},(_,i)=>({id:`o${i}`,label:`سفارش ${i}`,detail:"ثبت شده",href:`/orders/o${i}`}));
 vi.stubGlobal("fetch",vi.fn().mockResolvedValue(new Response(JSON.stringify({success:true,data:{title:"مشتری",subtitle:"پرونده",details:[],groups:[{kind:"order",label:"سفارش‌ها",total:12,items}]}}),{status:200})));
 render(<Providers><RelatedDocuments kind="customer" id="c1"/></Providers>);
 expect((await screen.findByRole("link",{name:/سفارش 0/})).getAttribute("href")).toBe("/orders/o0");
 const summary=await screen.findByText(/مورد دیگر/);await userEvent.click(summary);
 await waitFor(()=>expect(screen.getByRole("link",{name:/سفارش 11/}).getAttribute("href")).toBe("/orders/o11"));
});
it("refreshes another tab on a broadcast without rebroadcasting it",async()=>{
 class Channel { static instances: Channel[]=[]; onmessage: ((event:{data:string})=>void)|null=null;postMessage=vi.fn();close=vi.fn();constructor(){Channel.instances.push(this);} }
 vi.stubGlobal("BroadcastChannel",Channel);
 render(<Providers><Example/></Providers>);
 await screen.findByText("نسخه 1");
 const instance=Channel.instances[0];
 instance.onmessage?.({data:"changed"});
 await screen.findByText("نسخه 2");
 expect(instance.postMessage).not.toHaveBeenCalled();
 cleanup(); expect(instance.close).toHaveBeenCalled();
});
