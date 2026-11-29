import { redirect } from "next/navigation";

/** Link único para la puerta (se manda una vez): abre el scanner; sin sesión pide el PIN de puerta. */
export default function PuertaPage() {
  redirect("/scanner");
}
