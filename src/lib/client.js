export async function api(name, body) {
  const response = await fetch(
    "/api/" + name,
    body
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : { cache: "no-store" },
  );
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new Error(data.error || "Ошибка запроса " + response.status);
  }
  return response.json();
}
export const roles = {
  admin: "Администратор",
  visitor: "Посетитель",
  analyst: "Аналитик",
  operator: "Оператор",
};
