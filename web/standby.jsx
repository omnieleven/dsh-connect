// Standby profile for the real DSH web kernel. It only admits empty state,
// browser preferences and UI. There is no RPC target before authentication.
import { HeroShell } from "@deepseek-ai/dsh-client-ui-conversation/src/client/skeleton/EmptyHero.tsx";
import {
  BrandWordmark,
  FishLogo,
} from "@deepseek-ai/dsh-client-ui-primitives/client";
import bar from "@deepseek-ai/dsh-client-ui-conversation/src/client/skeleton/InputBar.module.css";
import "./standby.css";
import { installGestures } from "./gestures.js";
export const inject = ["slots", "modules", "layout"];
export async function apply(ctx) {
  ctx.effect(() => installGestures(ctx), "installed app edge navigation");
  ctx.slots.inject("main", () =>
    ctx.slots.register(
      {
        name: "main",
        key: "dsh-connect",
        locale: "dsh-connect",
        children: {
          "connect.home": { kind: "single", scope: "root" },
        },
      },
      Home,
    ),
  );
  ctx.layout.selectPanel("dsh-connect");
  const install = () =>
    ctx.plugin({
      name: "connect-sidebar",
      inject: ["slots"],
      apply: emptySidebar,
    });
  const sidebar = await install();
  window.__DSH_VIEW__.register(ctx, sidebar, install);
}
function emptySidebar(ctx) {
  ctx.slots.inject("sidebar.workspaces", () =>
    ctx.slots.register(
      {
        name: "sidebar.workspaces",
        children: { "connect.hosts": { kind: "single", scope: "root" } },
      },
      ({ wide, renderSlot }) => renderSlot("connect.hosts", { wide }),
    ),
  );
  ctx.slots.inject("sidebar.brand.name", () =>
    ctx.slots.register({ name: "sidebar.brand.name" }, () => (
      <BrandWordmark includeMark={false} />
    )),
  );
  ctx.slots.inject("sidebar.brand.mark", () =>
    ctx.slots.register({ name: "sidebar.brand.mark" }, ({ size }) => (
      <FishLogo size={size} />
    )),
  );
}
function Home({ renderSlot, t }) {
  return (
    <main className="dsc-home">
      <div className="dsc-welcome">
        <HeroShell t={t} renderSlot={(_, props, { fallback }) => fallback} />
        {renderSlot("connect.home", {
          language: window.__DSH_VIEW__.language,
          card: bar.card + " " + bar.cardWorkspaceTrigger,
        })}
      </div>
    </main>
  );
}
