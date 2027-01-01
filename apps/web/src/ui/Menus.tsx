import { Online, Position } from "./Online";
import { PaceCars } from "./Challenge";
import { Settings } from "./Settings";
import { Economy } from "./Economy";
import { Account, Archive, Standings } from "./Accounts";
import { game } from "../store";
export default function Menus({
  modal,
  racing,
}: {
  modal: string;
  racing: boolean;
}) {
  return (
    <>
      {["Garage", "Shop", "Crates", "Streak", "Nations Cup"].includes(
        modal,
      ) && <Economy key={game.track.date} page={modal} />}
      {racing && <Position />}
      {(modal === "Friends" || modal === "Online") && (
        <Online quick={modal === "Online"} />
      )}
      {modal === "Pace cars" && <PaceCars />}
      {modal === "Settings" && <Settings />}
      {(modal === "Account" || modal === "Welcome") && (
        <Account welcome={modal === "Welcome"} />
      )}
      {modal === "Archive" && <Archive />}
      {modal === "Standings" && <Standings key={game.track.date} />}
    </>
  );
}
