// @vitest-environment jsdom
import React from "react";
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { tehranDateKey } from "@/lib/attendance";
import { ProjectCalendar } from "@/components/calendar/ProjectCalendar";
import type { AuthUser } from "@/lib/store/auth";
const mock=vi.hoisted(()=>({get:vi.fn()}));
vi.mock("@/infrastructure/api/client",()=>({api:{get:mock.get}}));
const date=tehranDateKey(new Date());
const data={timezone:"Asia/Tehran",scope:"all",people:[{id:"v1",name:"ویزیتور الف",role:"visitor"}],events:[
 {id:"visit-1",date,at:`${date}T07:00:00Z`,kind:"visit",title:"برنامهٔ مشتری الف",detail:"برنامه‌ریزی‌شده",actorId:"v1",actorName:"ویزیتور الف",href:"/visits/visit1"},
 {id:"order-1",date,at:`${date}T08:00:00Z`,kind:"order",title:"سفارش مشتری الف",detail:"تأییدشده",actorId:"v1",actorName:"ویزیتور الف",href:"/orders/o1",sale:true,amount:120},
 {id:"attendance-1",date,at:null,kind:"attendance",title:"حضور و غیاب الف",detail:"تأخیر ۱۰ دقیقه",actorId:"v1",actorName:"ویزیتور الف",href:"/attendance",issue:true},
]};
const manager={id:"gm",name:"مدیر",role:"general_manager"} as AuthUser;
function mount(user=manager){ return render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}><ProjectCalendar user={user}/></QueryClientProvider>); }
afterEach(()=>{cleanup();mock.get.mockReset();});
it("shows all events without choosing a visitor and opens the day modal with links and planning date",async()=>{
 mock.get.mockResolvedValue({data}); const click=userEvent.setup();mount();
 const today=await screen.findByRole("button",{name:/۳ رویداد/}); await click.click(today);
 const dialog=screen.getByRole("dialog"); expect(within(dialog).getByText("برنامهٔ مشتری الف")).toBeTruthy();expect(within(dialog).getByText("سفارش مشتری الف")).toBeTruthy();expect(within(dialog).getByText("حضور و غیاب الف")).toBeTruthy();
 expect(within(dialog).getByRole("link",{name:"برنامه‌ریزی ویزیت این روز"}).getAttribute("href")).toBe(`/visit-planner/new?date=${date}`);
});
it("filters issues and carries the selected visitor into the visit planner",async()=>{
 mock.get.mockResolvedValue({data}); const click=userEvent.setup();mount();await screen.findByRole("button",{name:/۳ رویداد/});
 await click.click(screen.getByRole("button",{name:"فیلترها"}));await click.selectOptions(screen.getByLabelText("فرد مرتبط"),"v1");
 await click.click(screen.getByRole("checkbox",{name:"فقط تأخیر، غیبت و خروج زودتر ثبت‌شده"}));
 await click.click(await screen.findByRole("button",{name:/۱ رویداد/}));const dialog=screen.getByRole("dialog");
 expect(within(dialog).getByText("حضور و غیاب الف")).toBeTruthy();expect(within(dialog).queryByText("سفارش مشتری الف")).toBeNull();
 expect(within(dialog).getByRole("link",{name:"برنامه‌ریزی ویزیت این روز"}).getAttribute("href")).toBe(`/visit-planner/new?date=${date}&visitor=v1`);
});
it("does not expose the person selector for a visitor",async()=>{
 mock.get.mockResolvedValue({data:{...data,scope:"self"}});const click=userEvent.setup();mount({id:"v1",name:"ویزیتور",role:"visitor"} as AuthUser);
 await screen.findByRole("button",{name:/۳ رویداد/});await click.click(screen.getByRole("button",{name:"فیلترها"}));expect(screen.queryByLabelText("فرد مرتبط")).toBeNull();
});
it("opens the requested day directly when reached from another document",async()=>{
 mock.get.mockResolvedValue({data});mount(manager);
 cleanup();
 render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}><ProjectCalendar user={manager} initialDate={date}/></QueryClientProvider>);
 const dialog=await screen.findByRole("dialog");expect(within(dialog).getByText("سفارش مشتری الف")).toBeTruthy();
});
