import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import OriginalSentencesPage from "./OriginalSentencesPage";

export default async function Page() {
  const cookieStore = await cookies();
  const authToken = cookieStore.get("authToken")?.value;
  const userId = cookieStore.get("userId")?.value;

  if (!authToken || !userId) {
    redirect("/login");
  }
  return <OriginalSentencesPage authToken={authToken} />;
}
