// Sinema modu üst süreç aktörü: içerik aktöründen gelen durum mesajlarını pencereye iletir.

export class RigelCinemaParent extends JSWindowActorParent {
  receiveMessage(message) {
    if (message.name !== "RigelCinema:RateChanged") return;
    const browser = this.browsingContext.top.embedderElement;
    const win = browser?.documentGlobal ?? browser?.ownerGlobal;
    win?.Rigel?.cinema?._onRate?.(message.data?.rate);
  }
}
