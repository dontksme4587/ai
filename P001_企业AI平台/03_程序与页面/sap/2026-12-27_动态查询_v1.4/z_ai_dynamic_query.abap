FUNCTION z_ai_dynamic_query.
*" IMPORTING VALUE(IV_REQUEST) TYPE STRING
*" EXPORTING VALUE(EV_RESPONSE) TYPE STRING
  TYPES ty_strings TYPE STANDARD TABLE OF string WITH EMPTY KEY.
  TYPES: BEGIN OF ty_tab,
           tab TYPE string,
           kind TYPE string,
           cols TYPE ty_strings,
         END OF ty_tab,
         BEGIN OF ty_link,
           li TYPE i, lf TYPE string, ri TYPE i, rf TYPE string,
         END OF ty_link,
         BEGIN OF ty_filter,
           idx TYPE i, field TYPE string, val TYPE string, batch TYPE i,
         END OF ty_filter,
         BEGIN OF ty_req,
           protocol TYPE i, operation TYPE string, evidence TYPE i,
           tables TYPE STANDARD TABLE OF ty_tab WITH EMPTY KEY,
           links TYPE STANDARD TABLE OF ty_link WITH EMPTY KEY,
           filters TYPE STANDARD TABLE OF ty_filter WITH EMPTY KEY,
         END OF ty_req,
         BEGIN OF ty_meta,
           tab TYPE string, keys TYPE ty_strings,
         END OF ty_meta,
         BEGIN OF ty_field,
           name TYPE string, text TYPE string, length TYPE i, datatype TYPE string, decimals TYPE i,
         END OF ty_field,
         BEGIN OF ty_response,
           protocol TYPE i, operation TYPE string, error TYPE string,
           sql TYPE string, selected TYPE i, complete TYPE i, root_count TYPE i, source_utc TYPE string,
           fields TYPE STANDARD TABLE OF ty_field WITH EMPTY KEY,
           meta TYPE STANDARD TABLE OF ty_meta WITH EMPTY KEY,
           records TYPE STANDARD TABLE OF ty_strings WITH EMPTY KEY,
         END OF ty_response.
  DATA: req TYPE ty_req, res TYPE ty_response,
        dict TYPE STANDARD TABLE OF dfies,
        tabname TYPE tabname, descr TYPE REF TO cl_abap_structdescr,
        components TYPE cl_abap_structdescr=>component_table,
        output TYPE REF TO data, cells TYPE ty_strings,
        cols TYPE ty_strings, ordering TYPE ty_strings,
        predicates TYPE ty_strings, cross_on TYPE ty_strings,
        batches TYPE ty_strings, clauses TYPE ty_strings,
        query_from TYPE string, part TYPE string, join_type TYPE string,
        root TYPE i, last_batch TYPE i, used TYPE i, volume TYPE i.
  FIELD-SYMBOLS <rows> TYPE STANDARD TABLE.
  ev_response = '{"protocol":1,"error":"PLAN"}'.
  IF sy-sysid <> 'S4H' OR sy-mandt <> '400'.
    ev_response = '{"protocol":1,"error":"DENIED"}'.
    RETURN.
  ENDIF.
  TRY.
      IF strlen( iv_request ) > 250000.
        RETURN.
      ENDIF.
      /ui2/cl_json=>deserialize( EXPORTING json = iv_request
        pretty_name = /ui2/cl_json=>pretty_mode-low_case CHANGING data = req ).
      IF req-protocol <> 1 OR lines( req-tables ) NOT BETWEEN 1 AND 12
         OR lines( req-links ) > 100 OR lines( req-filters ) > 2000
         OR ( req-operation <> 'sample' AND req-operation <> 'keys'
              AND req-operation <> 'fields' AND req-operation <> 'staged' AND req-operation <> 'full' AND req-operation <> 'full_staged' ).
        RETURN.
      ENDIF.
      res-protocol = 1.
      res-operation = req-operation.
      LOOP AT req-tables INTO DATA(t).
        DATA(i) = sy-tabix.
        IF t-tab IS INITIAL OR strlen( t-tab ) > 30 OR
           t-tab CN 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_'.
          RETURN.
        ENDIF.
        tabname = t-tab.
        " Local minimum exclusions. SAP display authorization is still mandatory.
        IF tabname CP 'USR*' OR
           tabname CP 'USH*' OR
           tabname CP 'USREF*' OR
           tabname CP 'RFCDES*' OR
           tabname CP 'RFCDOC*' OR
           tabname CP 'SECSTORE*' OR
           tabname CP 'SSFA*' OR
           tabname CP 'AGR_*' OR
           tabname CP 'UST*'.
          ev_response = '{"protocol":1,"error":"DENIED"}'.
          RETURN.
        ENDIF.
        AUTHORITY-CHECK OBJECT 'S_TABU_NAM'
          ID 'TABLE' FIELD tabname ID 'ACTVT' FIELD '03'.
        IF sy-subrc <> 0.
          ev_response = '{"protocol":1,"error":"DENIED"}'.
          RETURN.
        ENDIF.
        ev_response = '{"protocol":1,"error":"SCHEMA"}'.
        SELECT SINGLE tabname FROM dd02l
          WHERE tabname = @tabname AND as4local = 'A'
            AND tabclass = 'TRANSP' AND clidep = 'X'
          INTO @DATA(active_table).
        IF sy-subrc <> 0.
          RETURN.
        ENDIF.
        CLEAR dict.
        CALL FUNCTION 'DDIF_FIELDINFO_GET'
          EXPORTING tabname = tabname langu = sy-langu
          TABLES dfies_tab = dict
          EXCEPTIONS OTHERS = 1.
        IF sy-subrc <> 0 OR dict IS INITIAL.
          RETURN.
        ENDIF.
        APPEND INITIAL LINE TO res-meta ASSIGNING FIELD-SYMBOL(<meta>).
        <meta>-tab = t-tab.
        LOOP AT dict INTO DATA(df).
          IF df-keyflag = 'X' AND df-datatype <> 'CLNT'.
            APPEND CONV string( df-fieldname ) TO <meta>-keys.
          ENDIF.
          IF req-operation = 'fields'.
            APPEND VALUE #( name = df-fieldname text = df-fieldtext
                            length = df-leng datatype = df-datatype decimals = df-decimals ) TO res-fields.
          ENDIF.
        ENDLOOP.
        IF req-operation = 'fields'.
          EXIT.
        ENDIF.
        IF <meta>-keys IS INITIAL.
          RETURN.
        ENDIF.
        IF req-operation = 'keys'.
          CONTINUE.
        ENDIF.
        descr ?= cl_abap_typedescr=>describe_by_name( tabname ).
        IF i = 1.
          DATA(root_descr) = descr.
        ENDIF.
        DATA(project) = t-cols.
        APPEND LINES OF <meta>-keys TO project.
        LOOP AT project INTO DATA(col).
          IF strlen( col ) > 30 OR col IS INITIAL OR
             col CN 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_' OR
             NOT line_exists( dict[ fieldname = col ] ).
            RETURN.
          ENDIF.
          DATA(alias) = |C{ lines( components ) + 1 }|.
          APPEND VALUE #( name = alias type = descr->get_component_type(
            col ) ) TO components.
          APPEND |T{ i }~{ col } AS { alias }| TO cols.
        ENDLOOP.
        LOOP AT <meta>-keys INTO DATA(k).
          APPEND |T{ i }~{ k } DESCENDING| TO ordering.
        ENDLOOP.
      ENDLOOP.
      IF req-operation <> 'sample' AND req-operation <> 'staged' AND req-operation <> 'full' AND req-operation <> 'full_staged'.
        ev_response = /ui2/cl_json=>serialize( data = res
          pretty_name = /ui2/cl_json=>pretty_mode-low_case ).
        RETURN.
      ENDIF.
      ev_response = '{"protocol":1,"error":"PLAN"}'.
      IF lines( cols ) > 960 OR req-tables[ 1 ]-kind <> 'ROOT'.
        RETURN.
      ENDIF.
      LOOP AT req-links INTO DATA(edge).
        IF edge-li < 1 OR edge-li >= edge-ri OR edge-ri > lines( req-tables )
           OR NOT line_exists( req-tables[ edge-li ]-cols[ table_line = edge-lf ] )
           OR NOT line_exists( req-tables[ edge-ri ]-cols[ table_line = edge-rf ] ).
          RETURN.
        ENDIF.
      ENDLOOP.
      LOOP AT req-filters INTO DATA(f).
        IF f-idx < 1 OR f-idx > lines( req-tables ) OR f-batch NOT BETWEEN 0 AND 500
           OR strlen( f-val ) > 128 OR f-val IS INITIAL
           OR NOT line_exists( req-tables[ f-idx ]-cols[ table_line = f-field ] ).
          RETURN.
        ENDIF.
        IF f-batch = 0.
          IF req-tables[ f-idx ]-kind = 'ROOT'.
            RETURN.
          ENDIF.
          CONTINUE.
        ENDIF.
        IF f-batch <> last_batch.
          IF f-batch <> last_batch + 1.
            RETURN.
          ENDIF.
          IF clauses IS NOT INITIAL.
            APPEND |( { concat_lines_of( table = clauses sep = ` AND ` ) } )| TO batches.
          ENDIF.
          CLEAR clauses.
          last_batch = f-batch.
        ENDIF.
        APPEND |T{ f-idx }~{ f-field } = { cl_abap_dyn_prg=>quote( f-val ) }| TO clauses.
      ENDLOOP.
      IF clauses IS NOT INITIAL.
        APPEND |( { concat_lines_of( table = clauses sep = ` AND ` ) } )| TO batches.
      ENDIF.
      LOOP AT req-tables INTO t.
        i = sy-tabix.
        IF t-kind = 'ROOT'.
          root = i.
          part = |{ t-tab } AS T{ i }|.
          CLEAR cross_on.
        ELSEIF t-kind = 'INNER' OR t-kind = 'LEFT'.
          CLEAR predicates.
          LOOP AT req-links INTO edge WHERE ri = i AND li = root.
            APPEND |T{ root }~{ edge-lf } = T{ i }~{ edge-rf }| TO predicates.
            used = used + 1.
          ENDLOOP.
          IF predicates IS INITIAL.
            RETURN.
          ENDIF.
          LOOP AT req-filters INTO f WHERE idx = i AND batch = 0.
            APPEND |T{ i }~{ f-field } = { cl_abap_dyn_prg=>quote( f-val ) }| TO predicates.
          ENDLOOP.
          join_type = COND #( WHEN t-kind = 'INNER' THEN 'INNER' ELSE 'LEFT OUTER' ).
          part = |( { part } { join_type } JOIN { t-tab } AS T{ i } ON | &&
                 |{ concat_lines_of( table = predicates sep = ` AND ` ) } )|.
        ELSE.
          RETURN.
        ENDIF.
        LOOP AT req-links INTO edge WHERE ri = i AND li < root.
          APPEND |T{ edge-li }~{ edge-lf } = T{ i }~{ edge-rf }| TO cross_on.
          used = used + 1.
        ENDLOOP.
        IF i = lines( req-tables ) OR req-tables[ i + 1 ]-kind = 'ROOT'.
          IF root = 1.
            query_from = part.
          ELSEIF cross_on IS NOT INITIAL.
            query_from = |( { query_from } INNER JOIN { part } ON | &&
                         |{ concat_lines_of( table = cross_on sep = ` AND ` ) } )|.
          ELSE.
            RETURN.
          ENDIF.
        ENDIF.
      ENDLOOP.
      IF used <> lines( req-links ).
        RETURN.
      ENDIF.
      ev_response = '{"protocol":1,"error":"EXECUTE"}'.
      DATA(line_type) = cl_abap_structdescr=>create( components ).
      DATA(table_type) = cl_abap_tabledescr=>create( p_line_type = line_type ).
      CREATE DATA output TYPE HANDLE table_type.
      ASSIGN output->* TO <rows>.
      DATA(select_list) = concat_lines_of( table = cols sep = `, ` ).
      DATA(sort_list) = concat_lines_of( table = ordering sep = `, ` ).
      DATA(condition) = concat_lines_of( table = batches sep = ` OR ` ).
      DATA(nl) = cl_abap_char_utilities=>newline.
      DATA stamp TYPE timestampl.
      GET TIME STAMP FIELD stamp.
      res-source_utc = |{ stamp TIMESTAMP = ISO }Z|.
      IF req-operation = 'staged' OR req-operation = 'full_staged'.
        IF batches IS NOT INITIAL.
          ev_response = '{"protocol":1,"error":"PLAN"}'.
          RETURN.
        ENDIF.
        DATA: root_conditions TYPE ty_strings, root_parts TYPE ty_strings,
              root_sorts TYPE ty_strings, root_data TYPE REF TO data,
              key_components TYPE cl_abap_structdescr=>component_table.
        FIELD-SYMBOLS <root_keys> TYPE STANDARD TABLE.
        LOOP AT res-meta[ 1 ]-keys INTO DATA(key_name).
          APPEND VALUE #( name = key_name type = root_descr->get_component_type( key_name ) ) TO key_components.
          APPEND |T1~{ key_name }| TO root_parts.
          APPEND |T1~{ key_name } DESCENDING| TO root_sorts.
        ENDLOOP.
        DATA(root_cols) = concat_lines_of( table = root_parts sep = `, ` ).
        DATA(root_order) = concat_lines_of( table = root_sorts sep = `, ` ).
        DATA(root_type) = cl_abap_tabledescr=>create(
          p_line_type = cl_abap_structdescr=>create( key_components ) ).
        CREATE DATA root_data TYPE HANDLE root_type.
        ASSIGN root_data->* TO <root_keys>.
        DATA(root_limit) = COND i( WHEN req-operation = 'full_staged' THEN 501 ELSE 100 ).
        SELECT DISTINCT (root_cols) FROM (query_from)
          ORDER BY (root_order) INTO TABLE @<root_keys> UP TO @root_limit ROWS.
        IF lines( <root_keys> ) > 500.
          ev_response = '{"protocol":1,"error":"LIMIT"}'.
          RETURN.
        ENDIF.
        IF req-evidence = 1.
          res-sql = |SELECT DISTINCT { root_cols } FROM { query_from }{ nl }| &&
                    |ORDER BY { root_order } INTO TABLE @<root_keys> UP TO { root_limit } ROWS.{ nl }|.
        ENDIF.
        LOOP AT <root_keys> ASSIGNING FIELD-SYMBOL(<root_row>).
          CLEAR predicates.
          LOOP AT res-meta[ 1 ]-keys INTO key_name.
            ASSIGN COMPONENT key_name OF STRUCTURE <root_row> TO FIELD-SYMBOL(<root_value>).
            IF sy-subrc <> 0.
              RETURN.
            ENDIF.
            DATA(quoted_key) = cl_abap_dyn_prg=>quote( CONV string( <root_value> ) ).
            APPEND |T1~{ key_name } = { quoted_key }| TO predicates.
          ENDLOOP.
          APPEND |( { concat_lines_of( table = predicates sep = ` AND ` ) } )| TO root_conditions.
        ENDLOOP.
        IF root_conditions IS INITIAL.
          ev_response = /ui2/cl_json=>serialize( data = res
            pretty_name = /ui2/cl_json=>pretty_mode-low_case ).
          RETURN.
        ENDIF.
        condition = concat_lines_of( table = root_conditions sep = ` OR ` ).
        IF req-operation = 'full_staged'.
          res-root_count = lines( <root_keys> ).
        ENDIF.
      ENDIF.
      DATA(row_limit) = COND i( WHEN req-operation = 'sample' AND lines( req-tables ) = 1
                              AND batches IS INITIAL THEN 100 ELSE 5001 ).
      SELECT (select_list) FROM (query_from) WHERE (condition)
        ORDER BY (sort_list) INTO TABLE @<rows> UP TO @row_limit ROWS.
      IF req-evidence = 1.
        res-selected = lines( <rows> ).
        res-sql = res-sql && |SELECT { select_list }{ nl }FROM { query_from }|.
        IF condition IS NOT INITIAL.
          res-sql = res-sql && |{ nl }WHERE { condition }|.
        ENDIF.
        res-sql = res-sql && |{ nl }ORDER BY { sort_list }{ nl }INTO TABLE @<rows> UP TO { row_limit } ROWS.|.
      ENDIF.
      DATA: previous TYPE ty_strings, current TYPE ty_strings, groups TYPE i.
      DATA(first_key) = lines( req-tables[ 1 ]-cols ) + 1.
      DATA(key_count) = lines( res-meta[ 1 ]-keys ).
      LOOP AT <rows> ASSIGNING FIELD-SYMBOL(<row>).
        IF batches IS INITIAL AND req-operation <> 'full' AND req-operation <> 'full_staged'.
          CLEAR current.
          DO key_count TIMES.
            DATA(key_index) = first_key + sy-index - 1.
            ASSIGN COMPONENT key_index OF STRUCTURE <row> TO FIELD-SYMBOL(<key>).
            APPEND CONV string( <key> ) TO current.
          ENDDO.
          IF current <> previous.
            groups = groups + 1.
            IF groups > 100.
              EXIT.
            ENDIF.
            previous = current.
          ENDIF.
        ENDIF.
        IF lines( res-records ) >= 5000.
          ev_response = '{"protocol":1,"error":"LIMIT"}'.
          RETURN.
        ENDIF.
        CLEAR cells.
        DO lines( components ) TIMES.
          ASSIGN COMPONENT sy-index OF STRUCTURE <row> TO FIELD-SYMBOL(<value>).
          DATA(cell) = CONV string( <value> ).
          volume = volume + strlen( cell ) + 3.
          IF volume > 15000000.
            ev_response = '{"protocol":1,"error":"LIMIT"}'.
            RETURN.
          ENDIF.
          APPEND cell TO cells.
        ENDDO.
        APPEND cells TO res-records.
      ENDLOOP.
      IF req-operation = 'full' OR req-operation = 'full_staged'.
        res-complete = 1.
      ENDIF.
      ev_response = /ui2/cl_json=>serialize( data = res
        pretty_name = /ui2/cl_json=>pretty_mode-low_case ).
    CATCH cx_root.
      ev_response = '{"protocol":1,"error":"EXECUTE"}'.
  ENDTRY.
ENDFUNCTION.
