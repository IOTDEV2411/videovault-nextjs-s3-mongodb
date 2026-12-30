import { NextResponse } from "next/server";
import { getOptionalSessionUser } from "@/lib/auth/request";

export async function GET(request: Request) {
  try {
    const user = await getOptionalSessionUser(request);
    if (!user) {
      return NextResponse.json(
        { authenticated: false, user: null },
        {
          status: 200,
          headers: { "Cache-Control": "no-store" },
        },
      );
    }

    return NextResponse.json(
      { authenticated: true, user },
      {
        status: 200,
        headers: { "Cache-Control": "no-store" },
      },
    );
  } catch {
    return NextResponse.json(
      { authenticated: false, user: null },
      {
        status: 200,
        headers: { "Cache-Control": "no-store" },
      },
    );
  }
}
