Deno.serve((request) => {
  const headers = {
    "Access-Control-Allow-Origin": Deno.env.get("ALLOWED_ORIGIN") ?? "*",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "OPTIONS, POST",
  };
  if (request.method === "OPTIONS") return new Response(null, { headers });
  return Response.json({
    error: "Gruppens privatlivspolitik kan kopieres under Brugeradministration.",
  }, { status: 410, headers });
});
