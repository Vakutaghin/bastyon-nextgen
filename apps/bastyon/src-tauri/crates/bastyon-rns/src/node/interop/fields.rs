use super::*;

pub(super) fn check_fields(
    peer: &mut Peer,
    runtime: &Runtime,
    rx: &mpsc::Receiver<RnsEvent>,
    to: [u8; 16],
    our: &str,
    target: &str,
) {
    let raw = b64(&hex::decode(target).unwrap());
    for (kind, body) in [("reply", "Ответ"), ("reaction", "👍")] {
        let mut relation = json!({"kind":kind,"target":target});
        if kind == "reply" {
            relation["quote"] = json!("Привет");
        }
        let custom = Custom {
            kind: "bastyon.relation/1".into(),
            data: json!({"relation":relation}).to_string(),
        };
        let id = runtime
            .send(to, "", body, &[], Method::Direct, Some(&custom))
            .unwrap();
        let got = peer.expect(kind, |v| v["message"]["content"] == json!(body));
        let msg = &got["message"];
        assert_eq!(msg["hash"], id);
        assert_eq!(msg["signature"], true);
        let fields = &msg["fields"];
        assert_eq!(fields["252"], b64(custom.data.as_bytes()));
        if kind == "reply" {
            assert_eq!(fields["48"], raw);
            assert_eq!(fields["49"], b64("Привет".as_bytes()));
        } else {
            assert_eq!(fields["64"], json!({"0":raw,"1":b64(body.as_bytes())}));
        }
        expect_ev(rx, "relation delivered", |ev| {
            is_state(ev, &id, "delivered")
        });
    }
    peer.cmd(
        json!({"send":our,"method":"direct","text":"**Ответ**","reply":target,"quote":"Привет"}),
    );
    let event = expect_ev(rx, "Python standard reply", |ev| {
        is_message(ev, "**Ответ**", "direct")
    });
    assert!(
        matches!(event,RnsEvent::Message{fields:Some(f),attachments,..} if attachments.is_empty() &&
        f.reply_to.as_deref()==Some(target) && f.quote.as_deref()==Some("Привет") && f.renderer==Some(2))
    );
    peer.cmd(json!({"send":our,"method":"direct","react":target,"emoji":"👍"}));
    let event = expect_ev(rx, "Python field-only reaction", |ev| {
        is_message(ev, "", "direct")
    });
    assert!(
        matches!(event,RnsEvent::Message{fields:Some(f),..} if f.reaction_to.as_deref()==Some(target) && f.reaction.as_deref()==Some("👍"))
    );
    assert_eq!(
        runtime
            .send(to, "", &"Я".repeat(500000), &[], Method::Direct, None)
            .unwrap_err(),
        "rns_too_large"
    );
}
