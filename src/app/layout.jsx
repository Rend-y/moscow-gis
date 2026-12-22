import "./globals.css";

export const metadata = {
  title: "Геопортал • Москва",
  description: "Парки, сады и библиотеки Москвы на локальной карте",
};

export default function Layout({ children }) {
  return (
    <html lang="ru">
      <body>{children}</body>
    </html>
  );
}
